import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from './plan.mjs';

const durations=Array.from({length:42},(_,i)=>i+4);
const ends=[10,20,30,40,50,60];
const split=(ends,opts={})=>plan({ends,durations,...opts}).parts.map(p=>p.seconds);
test('whole shots, front loaded',()=>{
  assert.deepEqual(split(ends),[40,20]);
  assert.deepEqual(plan({ends,durations}).parts.map(p=>[p.fromShot,p.toShot]),[[1,4],[5,6]]);
  assert.deepEqual(split([10,45,60]),[45,15]);
  assert.deepEqual(split([10,30,45]),[45]);
});
test('legal suffix even with short tail, sparse slots and long input',()=>{
  assert.deepEqual(split([20,40,45,47]),[40,7]);
  assert.deepEqual(split([20,35,45,55,75,95],{durations:[20,35,40,45]}),[35,40,20]);
  assert.deepEqual(split([10,40,50,80,100]),[40,40,20]);
});
test('protect dialogue or prefer scene breaks',()=>{
  assert.deepEqual(split(ends,{lockedAfter:[4]}),[30,30]);
  assert.deepEqual(split(ends,{preferAfter:[2]}),[20,40]);
});
test('round cumulative boundaries once',()=>{
  assert.deepEqual(split([20.4,40.4,60.7]),[40,21]);
  assert.deepEqual(split([12.5,23.5],{durations:[11,12.5],unit:0.5}),[12.5,11]);
});
test('fail closed on indivisible shots or illegal inputs',()=>{
  for (const ends of [[46,60],[25,25],[1,2],[]]) assert.throws(()=>split(ends));
  assert.throws(()=>split([20,40,60],{lockedAfter:[1,2]}));
  assert.throws(()=>split([20,37],{durations:[15,20,40]}));
});
