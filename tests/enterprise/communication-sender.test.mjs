import test from "node:test";
import assert from "node:assert/strict";
import {resolveCommunicationSender,verifyGmailSendingAddress} from "../../lib/communication-sender.mjs";
test("Charmin Greene uses the designated booking address, never the management mailbox",()=>{
 const address="booking@charmingreene.com";
 assert.deepEqual(resolveCommunicationSender({brandId:"charmin"}),{fromAddress:address,replyTo:address});
 assert.deepEqual(resolveCommunicationSender({brandId:"charmin",senderEmail:"Booking@CharminGreene.com",replyToEmail:address}),{fromAddress:address,replyTo:address});
 for(const input of [{senderEmail:"management@example.test"},{replyToEmail:"management@example.test"},{senderEmail:"booking@charmingreene.com\r\nBcc: other@example.test"}])assert.equal(resolveCommunicationSender({brandId:"charmin",...input}),null);
});
test("other businesses require their own configured identity and matching reply address",()=>{
 assert.deepEqual(resolveCommunicationSender({brandId:"fixture-brand",senderEmail:"Booking@fixture.example.test"}),{fromAddress:"booking@fixture.example.test",replyTo:"booking@fixture.example.test"});
 for(const x of [{brandId:"fixture-brand"},{brandId:"fixture-brand",senderEmail:"a@example.test",replyToEmail:"b@example.test"},{brandId:"fixture-brand",senderEmail:"a@example.test,b@example.test"},{brandId:"",senderEmail:"a@example.test"}])assert.equal(resolveCommunicationSender(x),null);
});
test("provider verification accepts only the exact single verified alias or primary identity",async()=>{
 const a="booking@example.test",other={sendAsEmail:"other@example.test",verificationStatus:"accepted"};
 assert.equal(await verifyGmailSendingAddress(a,async()=>({sendAs:[other,{sendAsEmail:"Booking@example.test",verificationStatus:"accepted"}]})),a);
 assert.equal(await verifyGmailSendingAddress(a,async()=>({sendAs:[{sendAsEmail:a,isPrimary:true}]})),a);
 for(const rows of [[],[other],[{sendAsEmail:a,verificationStatus:"pending"}],[{sendAsEmail:a,verificationStatus:"accepted"},{sendAsEmail:a,verificationStatus:"accepted"}],[{sendAsEmail:a,isPrimary:"true"}],[{sendAsEmail:a+"\r\nBcc: x@example.test",verificationStatus:"accepted"}]])await assert.rejects(verifyGmailSendingAddress(a,async()=>({sendAs:rows})),/No email was sent/);
 await assert.rejects(verifyGmailSendingAddress(a,async()=>{throw Error("scope denied")}),/No email was sent/);
 let calls=0;await assert.rejects(verifyGmailSendingAddress("invalid",async()=>{calls++;return {sendAs:[]}}),/No email was sent/);assert.equal(calls,0);
});
