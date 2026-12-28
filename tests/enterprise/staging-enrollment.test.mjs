import test from "node:test";
import assert from "node:assert/strict";
import {stagingOtpBody,verifiedStagingSession,approvedStagingOwner} from "../../lib/enterprise/staging-enrollment.mjs";
test("staging OTP accepts only a narrow sign-in request",()=>{
 assert.deepEqual(stagingOtpBody("email-otp/send-verification-otp",{email:" Owner@EXAMPLE.test ",type:"sign-in"}),{email:"owner@example.test",type:"sign-in"});
 assert.deepEqual(stagingOtpBody("sign-in/email-otp",{email:"owner@example.test",otp:"123456"}),{email:"owner@example.test",otp:"123456"});
 for(const [path,input] of [["email-otp/send-verification-otp",{email:"a@example.test",type:"email-verification"}],["email-otp/send-verification-otp",{email:"a@example.test",type:"forget-password"}],["email-otp/send-verification-otp",{email:"a@example.test",type:"sign-in",callbackURL:"https://elsewhere.test"}],["sign-in/email-otp",{email:"a@example.test",otp:"123"}],["sign-in/email-otp",{email:"a@example.test",otp:123456}],["sign-in/email-otp",{email:"a@example.test",otp:"123456",name:"new"}],["sign-up/email",{email:"a@example.test",type:"sign-in"}]])assert.equal(stagingOtpBody(path,input),null);
});
test("verified provider session must belong to the exact staging master",()=>{
 const user={id:"master",email:"owner@example.test",emailVerified:true};
 assert.equal(verifiedStagingSession({user},"master"),true);
 for(const x of [{...user,id:"other"},{...user,emailVerified:false},{...user,emailVerified:"true"},{...user,email:null}])assert.equal(verifiedStagingSession({user:x},"master"),false);
 assert.equal(verifiedStagingSession({user},undefined),false);
});
test("staging owner lookup requires exact id, active OWNER and approved email",async()=>{
 let calls=0;
 const sql=async(parts,...args)=>{calls++;assert.deepEqual(args,["master","owner@example.test"]);const q=parts.join("");assert.ok(q.includes("role='OWNER'")&&q.includes("AND active"));return [{auth_user_id:"master"}]};
 assert.equal(await approvedStagingOwner(sql,"master"," Owner@example.test "),true);
 assert.equal(await approvedStagingOwner(sql,undefined,"owner@example.test"),false);
 assert.equal(await approvedStagingOwner(sql,"master","invalid"),false);
 assert.equal(calls,1);
 for(const rows of [[],[{auth_user_id:"other"}],[{auth_user_id:"master"},{auth_user_id:"master"}],null])assert.equal(await approvedStagingOwner(async()=>rows,"master","owner@example.test"),false);
 assert.equal(await approvedStagingOwner(async()=>{throw Error("fixture")},"master","owner@example.test"),false);
});
