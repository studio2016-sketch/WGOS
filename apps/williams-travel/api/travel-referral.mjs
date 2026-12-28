import {recordReferral} from '../lib/referral.mjs';

export function POST(request) {
  return recordReferral(request, process.env.TRAVEL_ENABLE_REFERRALS === 'true' ? process.env : {});
}
