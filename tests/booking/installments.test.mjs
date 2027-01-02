import assert from "node:assert/strict";
import test from "node:test";
import { bookingInstallment } from "../../lib/booking-installment.ts";

test("An accepted quote can request the initial deposit and then a distinct remaining balance", () => {
  assert.deepEqual(bookingInstallment(500,150,0,false), { cents:15000,kind:"DEPOSIT" });
  assert.deepEqual(bookingInstallment(500,150,150,true), { cents:35000,kind:"BALANCE" });
  assert.throws(() => bookingInstallment(500,150,150,false), /already paid/);
  assert.throws(() => bookingInstallment(500,150,0,true), /Confirm the deposit/);
});
test("Full payments, fractional dollars and already settled bookings", () => {
  assert.deepEqual(bookingInstallment(250.50,0,0,false), { cents:25050,kind:"FULL_PAYMENT" });
  assert.deepEqual(bookingInstallment(500.10,150,200.05,true), { cents:30005,kind:"BALANCE" });
  assert.throws(() => bookingInstallment(500,0,500,false), /already paid/);
});
test("Malformed amounts and deposits above the accepted fee cannot create a charge", () => {
  for (const input of [[100,101,0],[100,0,-1],[NaN,5,0]]) {
    assert.throws(() => bookingInstallment(...input,false), /review/);
  }
});
