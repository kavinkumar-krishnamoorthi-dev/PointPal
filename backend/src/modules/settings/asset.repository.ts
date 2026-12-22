import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { Processed, unavailable } from '../attachments/decoder';
import { newObjectKey, Reference, sha256 } from '../attachments/private-store';
import type { Purpose, Raster } from '../attachments/upload';
import { Scope } from './settings.repository';

type Asset = Reference & {
  _id:Types.ObjectId; version:number; mime:Raster['mime']; status:'pending'|'ready'|'superseded'|'rejected';
};
const records = ({db}:Scope) => db.collection<Asset>('attachments');
const idField = (kind:Purpose) => kind === 'logo' ? 'logoId' : 'signatureId';
export const flagField = (kind:Purpose) => kind === 'logo' ? 'showLogo' : 'showSignature';

@Injectable()
export class AssetRepository {
  async current(scope:Scope, kind:Purpose) {
    const id = scope.seller[idField(kind)];
    if (!id) return;
    const item = await records(scope).findOne({
      tenantId:scope.tenantId, _id:id, purpose:kind, storage:'local', status:'ready',
    },{ session:scope.session });
    if (!item) throw unavailable();
    return item;
  }

  candidate(tenant:string, kind:Purpose, image:Processed):Asset {
    return { _id:new Types.ObjectId(), version:1, status:'pending', purpose:kind, mime:image.mime,
      sizeBytes:image.bytes.length, checksum:sha256(image.bytes), objectKey:newObjectKey(tenant,kind) };
  }

  async stage(scope:Scope, candidate:Asset, image:Processed) {
    const now = new Date();
    const record = { ...candidate, tenantId:scope.tenantId, uploadedBy:scope.actorId,
      storage:'local', codecVersion:'sharp-0.35.6-v1', width:image.width, height:image.height,
      createdAt:now, updatedAt:now, transitionedAt:now };
    await records(scope).insertOne(record,{session:scope.session});
  }

  async transition(scope:Scope, item:Asset, next:'rejected'|'ready'|'superseded') {
    const now = new Date();
    const result = await records(scope).updateOne({
      tenantId:scope.tenantId, _id:item._id, purpose:item.purpose, version:item.version,
      status:next === 'superseded' ? 'ready' : 'pending', objectKey:item.objectKey,
      checksum:item.checksum, storage:'local', mime:item.mime, sizeBytes:item.sizeBytes,
    },{ $set:{ status:next, updatedAt:now, transitionedAt:now }, $inc:{version:1} },{session:scope.session});
    if (!result.matchedCount) throw new ConflictException();
  }

  async bind(scope:Scope, kind:Purpose, current?:Asset, candidate?:Asset) {
    const {tenantId,seller,session,db} = scope;
    if (!current && !candidate) throw new NotFoundException();
    if (seller.version >= Number.MAX_SAFE_INTEGER) throw new ConflictException();
    const field = idField(kind), flag = flagField(kind);
    const hide = !candidate && seller.template[flag] === true;
    const result = await db.collection('settings').updateOne({
      tenantId, _id:seller._id, version:seller.version, [field]:current?._id ?? { $exists:false },
    },{
      $inc:{version:1},
      $set:{updatedAt:new Date(), ...(candidate && {[field]:candidate._id}), ...(hide && {['template.'+flag]:false})},
      ...(!candidate && {$unset:{[field]:''}}),
    },{session});
    if (!result.matchedCount) throw new ConflictException();
    if (current) await this.transition(scope,current,'superseded');
    if (candidate) await this.transition(scope,candidate,'ready');
    return { field, hide, flag };
  }

  // Explicit maintenance only. There is no automated physical purge. A pending
  // version cannot have historical consumers. Race promotion on the same row.
  async reconcilePending(scope:Scope) {
    const cutoff = new Date(Date.now()-24*60*60*1000);
    const rows = await records(scope).find({ tenantId:scope.tenantId, status:'pending', storage:'local',
      transitionedAt:{ $lte:cutoff }, hold:{ $ne:true } },{session:scope.session}).limit(50).toArray();
    let rejected = 0;
    for (const row of rows) {
      if (scope.seller.logoId?.equals(row._id) || scope.seller.signatureId?.equals(row._id)) continue;
      await this.transition(scope,row,'rejected');
      rejected++;
    }
    return rejected;
  }
}
