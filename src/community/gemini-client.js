export const geminiErrorMessage=code=>({
  gemini_not_configured:'Gemini is not configured. Add the server API key to enable AI drafts.',
  authentication_required:'Sign in to the private website to use Gemini.',
  local_access_only:'Local Gemini requests are available from this computer only.',
  unsupported_unit:'A unit is not supported by Gemini. Check the unit or use the local draft.',
  invalid_input:'The reviewed values could not be accepted. Check the results and ranges.',
  provider_quota:'Gemini quota is unavailable. Try later or generate a local draft.',
  rate_limited:'Please wait before generating another Gemini draft.',
  provider_authentication:'The server Gemini key could not authenticate. Check the server configuration.',
  model_unavailable:'The configured Gemini model is unavailable for this project.',
  invalid_provider_response:'Gemini returned an unusable response. The local values were preserved.',
  provider_timeout:'Gemini timed out. Try again or use the local draft.',
  provider_unavailable:'Gemini could not be reached. Use the local draft while offline.'
}[code]||'Gemini could not generate a draft. Your reviewed values are still available.');
export async function geminiStatus(){if(!navigator.onLine)return {configured:false,offline:true};const response=await fetch('/api/gemini/status',{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('Gemini connection is unavailable.');return response.json()}
export async function requestGeminiDraft(rows,locale,signal){const response=await fetch('/api/gemini/review',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,locale,rows:rows.map(({key,value,unit,low,high})=>({key,value,unit,low,high}))})});const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(geminiErrorMessage(result.code));if(result.provider!=='Gemini'||result.requiresClinicianReview!==true||!Array.isArray(result.observations)||typeof result.overview!=='string'||typeof result.model!=='string'||!Array.isArray(result.questionsForClinician)||!Array.isArray(result.limitations)||!result.questionsForClinician.every(item=>typeof item==='string')||!result.limitations.every(item=>typeof item==='string')||result.observations.some(item=>!rows.some(row=>row.key===item.testKey)||typeof item.explanation!=='string'))throw Error(geminiErrorMessage('invalid_provider_response'));return result}
