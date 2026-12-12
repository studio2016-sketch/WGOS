import {normalizeForecast} from '../lib/enterprise/forecast-evidence.mjs';
let text='';for await(const chunk of process.stdin){text+=chunk;if(text.length>10000000)throw Error('FORECAST_INPUT_TOO_LARGE');}
const request=JSON.parse(text);
if(!Array.isArray(request.forecasts)||request.forecasts.length>1000)throw Error('INVALID_FORECAST_BATCH');
const result=request.forecasts.map(f=>normalizeForecast(f,request.scopeId));
process.stdout.write(JSON.stringify({basis:'UNVERIFIED_PLANNING_SCENARIOS',scenarios:result,externalExecution:false}));
