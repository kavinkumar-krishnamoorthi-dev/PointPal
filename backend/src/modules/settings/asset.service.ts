import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { mongo } from 'mongoose';
import { Permission, requirePermissions } from '../../common/authorization-policy';
import { SettingsError } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { SettingsVerificationService } from '../auth/settings-verification.service';
import { Decoder, unavailable } from '../attachments/decoder';
import { PrivateStore, sha256 } from '../attachments/private-store';
import type { Purpose, Raster } from '../attachments/upload';
import { AssetRepository } from './asset.repository';
import { SettingsAuditService } from './audit.service';
import { AssetCommand, fingerprint, ReceiptService } from './receipt.service';
import { Actor, Scope, SettingsRepository } from './settings.repository';

function protect(actor:Actor, kind:Purpose, write:boolean, grant?:string) {
  const required = [write ? Permission.SettingsWrite : Permission.SettingsRead];
  requirePermissions(actor,{scope:'business',required});
  if (kind === 'logo') return;
  requirePermissions(actor,{scope:'business',required:[write ? Permission.SignatureWrite : Permission.SignatureRead]});
  if (!grant) throw new SettingsError('RECENT_PASSWORD_REQUIRED');
  return { purpose:write ? 'signatureWrite' : 'signatureRead', grant };
}

@Injectable()
export class AssetService {
  constructor(private readonly repo:SettingsRepository, private readonly assets:AssetRepository,
    private readonly storage:PrivateStore, private readonly decoder:Decoder,
    private readonly verification:SettingsVerificationService, private readonly throttle:RequestThrottling,
    private readonly receipts:ReceiptService, private readonly audit:SettingsAuditService) {}

  async get(actor:Actor, kind:Purpose, grant?:string) {
    const proof = protect(actor,kind,false,grant);
    const resolve = () => this.repo.run(actor,false,async scope => {
      if (proof) await this.verification.check(scope,proof);
      const item = await this.assets.current(scope,kind);
      if (!item) throw new NotFoundException();
      return item;
    });
    const current = await resolve();
    const bytes = await this.storage.read(actor.tenantId,current);
    // Never release bytes after a concurrent change of authorization or binding.
    const latest = await resolve();
    if (!latest._id.equals(current._id) || latest.checksum !== current.checksum) throw unavailable();
    return {mime:current.mime,bytes};
  }

  async change(actor:Actor, kind:Purpose, version:number, key:string, grant?:string,
    upload?:{ip:string; read:()=>Promise<Raster>}) {
    const proof = protect(actor,kind,true,grant);
    const check = async (scope:Scope) => {
      if (scope.seller.version !== version) throw new ConflictException();
      if (proof) await this.verification.check(scope,proof);
    };
    if (upload) {
      await this.throttle.consume('mediaIp',upload.ip);
      await this.throttle.consume('mediaOwner',actor.userId);
      const prior = await this.repo.run(actor,false,async scope => {
        if (await this.receipts.lookup(scope,key)) return true;
        await check(scope);
        return false;
      });
      if (!prior) await this.storage.ready();
    }
    const raw = await upload?.read();
    const command:AssetCommand = { section:'asset', kind, version, ...(raw && {original:sha256(raw.bytes)}) };
    const digest = (scope:Scope) => fingerprint(scope.keys.receipt,actor.userId,actor.tenantId,command,proof?.purpose);
    const lookup = (scope:Scope) => this.receipts.lookup(scope,key,digest(scope));
    const previous = await this.repo.run(actor,false,lookup);
    if (previous) return previous;

    const image = raw && await this.decoder.decode(kind,raw);
    const candidate = image && this.assets.candidate(actor.tenantId,kind,image);
    let staged = false;
    if (candidate && image) {
      const plan = await this.repo.run(actor,true,async scope => {
        const receipt = await lookup(scope);
        if (receipt) return {receipt};
        await check(scope);
        const current = await this.assets.current(scope,kind);
        if (current?.checksum === candidate.checksum) return {current};
        await this.assets.stage(scope,candidate,image);
        return {};
      });
      if (plan.receipt) return plan.receipt;
      if (plan.current) {
        await this.storage.read(actor.tenantId,plan.current);
      } else {
        try {
          await this.storage.put(actor.tenantId,candidate,image.bytes);
        } catch {
          // No promotion has been attempted. A failed reauthorization or
          // unavailable database leaves an inaccessible pending version.
          try {
            await this.repo.run(actor,true,scope => this.assets.transition(scope,candidate,'rejected'));
          } catch { /* Reconcile after the quarantine window. */ }
          throw unavailable();
        }
        staged = true;
      }
    }

    // The candidate is stable across transaction retries. On interruption or
    // ambiguous commit preserve it for scoped reconciliation, never unlink it.
    try {
      return await this.repo.run(actor,true,async scope => {
        const prior = await lookup(scope);
        if (prior) return prior;
        if (scope.seller.version !== version) throw new ConflictException();
        if (proof) await this.verification.consume(scope,proof);
        const current = await this.assets.current(scope,kind);
        const changed = !candidate || current?.checksum !== candidate.checksum;
        if (changed) {
          if (candidate && !staged) throw new ConflictException();
          const {field,hide,flag} = await this.assets.bind(scope,kind,current,candidate);
          const verb = !candidate ? 'remove' : current ? 'replace' : 'upload';
          await this.audit.append(scope,'settings.'+kind+'.'+verb,[field],candidate?._id ?? current!._id);
          if (hide) await this.audit.append(scope,'settings.invoice.update',[flag]);
        }
        const result = {version:version+Number(changed),changed};
        await this.receipts.record(scope,key,digest(scope),result);
        return result;
      });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        const prior = await this.repo.run(actor,false,lookup);
        if (prior) return prior;
        throw new ConflictException();
      }
      throw error;
    }
  }
}
