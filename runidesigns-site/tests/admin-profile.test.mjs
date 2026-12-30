import test from "node:test";
import assert from "node:assert/strict";
import {prepareAdminProfile,legacyTapChange} from "../shared/runi-admin-profile.mjs";
import {originalLegacyProfile,legacyRecord} from "../shared/runi-legacy.mjs";
import {projection} from "../shared/runi-profile.mjs";
test("admin can record later Showcase permission without exposing unselected fields",()=>{const prev=originalLegacyProfile(legacyRecord("mundo"));const raw={...prev,links:{call:"+16145513868",email:"test@example.com"},showcase:{enabled:true,fields:["business"],links:[],image:false,palette:{bg:"#ffffff",accent:"#000000"}}};assert.throws(()=>prepareAdminProfile(raw,prev,true,"",false));const p=prepareAdminProfile(raw,prev,true,"Client requested listing by email",true);assert.equal(projection(p,true).links.email,undefined);assert.equal(projection(p,true).palette.bg,"#ffffff");assert.equal(projection(p,true).business,"Mundo Latino Multi Service");});
test("unlisted profile can be edited without authorization to publish",()=>{const p=prepareAdminProfile({business:"Example",showcase:{enabled:false}},null,false,"",false);assert.equal(p.business,"Example");assert.throws(()=>prepareAdminProfile({business:"Example",showcase:{enabled:false}},null,true,"yes",true));});
test("legacy defaults preserve verified existing contact details",()=>{const p=originalLegacyProfile(legacyRecord("founder"));assert.equal(p.links.email.value,"brian@runidesigns.com");assert.equal(projection(p,true).links.call,undefined);});

test("changing only Showcase does not require replacing an existing Tap layout",()=>{const p=originalLegacyProfile(legacyRecord("mundo"));assert.equal(legacyTapChange(p,{...p,showcase:{enabled:true,fields:["business"]}},{mode:"keep"}),false);assert.equal(legacyTapChange(p,{...p,business:"Corrected name"},{mode:"keep"}),true);assert.equal(legacyTapChange(p,p,{mode:"remove"}),true);});
