import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/modules/pace-chart.js';
const {prepare,pace}=globalThis.PaceChart;
const make=(heart=false)=>({
 startPass:{crossed:2500},finish:{crossed:202500},
 points:Array.from({length:211},(_,i)=>[i*1000,25,121,i*4,heart?120+i/4:null])
});
test('chart clips interpolated gates and formats pace as minutes per km',()=>{
 const c=prepare(make());
 assert.equal(c.D,800);
 assert.equal(c.average,250);
 assert.equal(c.fastest,250);
 assert.equal(pace(c.average),'04:10');
 assert.equal(pace(359.8),'06:00');
 assert.equal(pace(null),'—');
 assert.equal(c.hasHR,false);
 assert.equal(c.hrAxis,null);
 assert.ok(c.rows.every(r=>r[2]===null));
});
test('heart trace is time weighted over the same 100 m window as pace',()=>{
 const c=prepare(make(true));
 assert.equal(c.hasHR,true);
 assert.deepEqual(c.rows[8],[400,250,145.625]);
 assert.equal(c.rows.at(-1)[0],800);
});
test('missing HR does not invalidate pace, long gaps break both lines',()=>{
 const r=make(true);
 for(let i=70;i<130;i++)r.points[i][4]=null;
 assert.deepEqual(prepare(r).rows[8],[400,250,null]);
 r.points.splice(70,60);
 assert.deepEqual(prepare(r).rows[8],[400,null,null]);
});
test('missing finish, reversed distance and incomplete starts skip chart',()=>{
 assert.equal(prepare({...make(),finish:null}),null);
 assert.equal(prepare({...make(),startPass:null}),null);
 const r=make();r.points[10][3]=0;
 assert.equal(prepare(r),null);
});
test('both ends use complete 100 metre windows even during a finishing surge',()=>{
 const r=make();
 for(const a of r.points)if(a[0]>196000)a[3]+=4*(a[0]-196000)/1000;
 const c=prepare(r);
 assert.equal(c.rows.at(-1)[1],185);
 assert.equal(c.fastest,c.rows.at(-1)[1]);
 assert.equal(c.rows[0][1],c.rows[1][1]);
});
test('watch peak retains its first raw timestamp, separate from 100 m averages',()=>{
 const r=make(true);
 r.points[61][4]=190;r.points[62][4]=190;r.points[210][4]=200;
 const c=prepare(r);
 assert.deepEqual(c.events.find(e=>e.kind==='heart'),{kind:'heart',m:234,time:61000,value:190});
 assert.ok(c.rows.every(row=>row[2]<190));
 assert.equal(c.events[0].m,50);
 assert.equal(c.events[0].time,15000);
});
test('exchanges interpolate onto watch distance, hold the cursor and skip gaps',()=>{
 const r=make();
 r.points.splice(80,30);
 const c=prepare(r,[{time:90500,dog:true},{time:60500,dog:false},{time:130000,dog:true},{time:204000,dog:true}]);
 assert.deepEqual(c.events.map(e=>[e.kind,e.m]),[['pace',50],['runner',232],['dog',510]]);
 const distances=Array.from({length:270},(_,i)=>PaceChart.cursor(c,i/270));
 assert.equal(distances.at(-1),800);
 assert.ok(distances.every((m,i)=>!i||m>=distances[i-1]));
 for(const e of c.events)assert.ok(distances.filter(m=>m===e.m).length>=19);
});
