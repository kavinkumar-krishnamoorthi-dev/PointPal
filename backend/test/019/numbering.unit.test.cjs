require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseNumbering,maximumLength,sampleNumber}=require('../../dist/modules/settings/numbering');
const invoice={prefix:'INV',separator:'-',year:'YYZZ',padding:6};
const credit={prefix:'CN',separator:'',year:'none',padding:4};
const command={invoice,credit,version:1};
const invalid=(changes,status=400)=>assert.throws(()=>parseNumbering({...command,...changes}),e=>e.getStatus()===status);
const sample=(format,ordinal=1,date='2026-04-01T00:00Z')=>sampleNumber(format,new Date(date),ordinal);

test('both complete formats are required and no starting value, scope or reset is writable',()=>{
  for(const v of [null,0,-1,0.1,Number.MAX_SAFE_INTEGER+1,'1'])invalid({version:v});
  for(const k of ['startingNumber','reset','tenantId','registrationKey','series','section','$inc','invoice.prefix']){
    invalid({[k]:1});
    invalid({credit:{...credit,[k]:1}});
  }
  for(const kind of ['invoice','credit']){
    for(const v of [null,{},[],undefined])invalid({[kind]:v});
    for(const field of Object.keys(invoice))invalid({[kind]:{...invoice,[field]:undefined}});
  }
});

test('ASCII normalization, distinct prefixes, reserved prefix and grammar',()=>{
  const body={...command,invoice:{...invoice,prefix:' inv '}};
  assert.deepEqual(parseNumbering(body),{...command,section:'numbering'});
  assert.equal(body.invoice.prefix,' inv ');
  for(const prefix of ['',' ','ABCDEFG','A2','A/B','A-B','ABC\n','\tA','A B','ß','ı','ſ','Ａ',42])
    invalid({invoice:{...invoice,prefix}});
  for(const prefix of [' pr ','inv','INV'])invalid({credit:{...credit,prefix}},422);
  invalid({invoice:{...invoice,prefix:'PR'}},422);
  for(const change of [{separator:'.'},{separator:'--'},{year:'YYYY'},{year:true},
    ...[0,-1,1.5,11,'2',NaN].map(padding=>({padding}))])invalid({invoice:{...invoice,...change}});
  const pair=parseNumbering({...command,invoice:{...credit,prefix:'C'}});
  assert.notEqual(sample(pair.invoice).sample,sample(pair.credit).sample);
});

test('maximum rendered width includes both separators when showing the year',()=>{
  for(const [format,width] of [[invoice,15],[{...invoice,padding:7},16],[{...invoice,padding:8},17],
    [{...credit,prefix:'ABCDEF',padding:10},16],[{...credit,prefix:'ABCDEF',separator:'/',padding:10},17]]){
    assert.equal(maximumLength(format),width);
    if(width>16)invalid({invoice:format},422);
    else assert.equal(sample(format).sample.length,width);
  }
});

test('synthetic samples use the India April boundary, compact century rollover and no stray separators',()=>{
  assert.equal(sample(invoice,1,'2026-03-31T18:29:59.999Z').sample,'INV-2526-000001');
  assert.equal(sample(invoice,1,'2026-03-31T18:30:00Z').sample,'INV-2627-000001');
  assert.equal(sample({...invoice,separator:'/'},42,'2099-04-01T00:00Z').sample,'INV/9900/000042');
  assert.equal(sample({...invoice,separator:''},2,'2100-04-01T00:00Z').sample,'INV0001000002');
  assert.deepEqual(sample(credit),{capacity:9999,maximumLength:6,sample:'CN0001'});
  assert.equal(sample({...credit,separator:'/'}).sample,'CN/0001');
});

test('fixed widths never grow, truncate, wrap or allocate on repeated preview',()=>{
  for(let padding=1;padding<=10;padding++){
    const series=Object.freeze({...credit,padding}),cap=10**padding-1;
    assert.deepEqual(sample(series,cap),{sample:'CN'+'9'.repeat(padding),capacity:cap,maximumLength:padding+2});
    for(const n of [0,-1,0.1,'1',NaN,cap+1])assert.throws(()=>sample(series,n),e=>e.getStatus()===422);
    assert.deepEqual(sample(series),sample(series));
  }
});

test('OpenAPI publishes only the protected configuration operation with a receipt',()=>{
  const pathToSpec=require('node:path').resolve(__dirname,'../../../docs/openapi.yaml');
  const spec=require('yaml').parse(require('node:fs').readFileSync(pathToSpec,'utf8'),
    {maxAliasCount:-1,strict:true,uniqueKeys:true});
  const path=spec.paths['/settings/numbering'];
  assert.deepEqual(Object.keys(path),['patch']);
  const op=path.patch;
  assert.equal(op.operationId,'patchSettingsNumbering');
  assert.equal(op['x-implementation-status'],'implemented');
  assert.equal(op['x-recent-password'],'numbering');
  assert.deepEqual(op.parameters.filter(p=>p.required).map(p=>p.name).sort(),['Idempotency-Key','Settings-Grant']);
  assert.equal(op.responses['200'].content['application/json'].schema.$ref,'#/components/schemas/SettingsReceipt');
  for(const schema of ['Numbering','SeriesFormat']){
    const shape=spec.components.schemas[schema];
    assert.equal(shape.additionalProperties,false);
    assert.deepEqual(shape.required.sort(),Object.keys(shape.properties).sort());
  }
});
