import { Injectable, NotFoundException } from '@nestjs/common';
import { mongo } from 'mongoose';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { InventoryConflict } from '../../common/http';
import { digest, same } from '../../common/record-security';
import { StockCommand } from './inventory.dto';
import { Actor, identity, InventoryRepository, Scope } from './inventory.repository';
import { StockPosting } from './stock-posting.service';

const operation='inventory.v1';
const receiptOf=(r:mongo.Document)=>({kind:'stock' as const,resultId:String(r.resultId),productId:String(r.productId),sequence:r.stockSequence});
const receipt=(s:Scope,key:string)=>s.db.collection('idempotencyKeys').findOne({tenantId:s.tenantId,operation,key},{session:s.session});
function requestHash(s:Scope,kid:string,cmd:StockCommand) {
  const key=s.keys.receipts.keys.get(kid);
  if(!key) throw new DatabaseUnavailable();
  return digest(key,[operation,...identity(s),cmd]);
}

@Injectable()
export class InventoryCommandService {
  constructor(private readonly repo:InventoryRepository,private readonly posting:StockPosting) {}

  preview(actor:Actor,cmd:StockCommand) {
    return this.repo.run(actor,'both',s=>this.posting.preview(s,cmd));
  }

  private async prior(s:Scope,key:string,cmd:StockCommand) {
    const row=await receipt(s,key);
    if(!row) return;
    if(!s.actorId.equals(row.actorId) || !same(row.requestHash,requestHash(s,row.digestKeyId,cmd)))
      throw new InventoryConflict('IDEMPOTENCY_CONFLICT');
    return receiptOf(row);
  }

  async execute(actor:Actor,key:string,cmd:StockCommand) {
    try {
      return await this.repo.run(actor,'write',async s=>{
        const replay=await this.prior(s,key,cmd);
        if(replay) return replay;
        const kid=s.keys.receipts.active;
        const record={tenantId:s.tenantId,actorId:s.actorId,operation,key,requestHash:requestHash(s,kid,cmd),digestKeyId:kid,
          ...await this.posting.post(s,cmd),responseCode:201,createdAt:new Date()};
        await s.db.collection('idempotencyKeys').insertOne(record,{session:s.session});
        return receiptOf(record);
      });
    } catch(error) {
      if(!(error instanceof mongo.MongoServerError) || error.code!==11000 || !error.keyPattern?.operation) throw error;
      return this.repo.run(actor,'write',async s=>{
        const prior=await this.prior(s,key,cmd);
        if(!prior) throw error;
        return prior;
      });
    }
  }

  lookup(actor:Actor,key:string) {
    return this.repo.run(actor,'both',async s=>{
      const row=await receipt(s,key);
      if(!row || !s.actorId.equals(row.actorId)) throw new NotFoundException();
      return receiptOf(row);
    });
  }
}
