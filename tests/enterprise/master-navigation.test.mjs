import test from "node:test";
import assert from "node:assert/strict";
import {masterBusinessLinks} from "../../lib/enterprise/master-navigation.mjs";
for(const id of ["fixture","a&brand=b","../admin","x?y#z"])test("encoded "+id,()=>{const links=masterBusinessLinks(id);assert.equal(links.length,4);for(const l of links)assert.equal(decodeURIComponent(l.href.split("?brand=")[1]),id);});
for(const id of [""," a",null,"x\n"])test("invalid "+id,()=>assert.throws(()=>masterBusinessLinks(id)));
