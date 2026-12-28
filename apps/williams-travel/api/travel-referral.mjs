import {recordReferral} from '../lib/referral.mjs';

export function POST(request) {
  return recordReferral(request);
}
