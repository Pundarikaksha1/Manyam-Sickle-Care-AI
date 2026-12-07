export async function scanDemo(page,{telugu=false}={}){
  await page.getByRole('checkbox',{name:telugu?'ఈ పత్రాన్ని ఈ పరికరంలో చదవడానికి కార్డుదారు సమ్మతి తీసుకున్నాను.':'I have the card holder’s consent to read this document on this device.'}).check();
  await page.getByRole('button',{name:telugu?'కల్పిత నమూనా స్కాన్ ప్రయత్నించండి':'Try a synthetic sample scan'}).click();
  await page.locator('.aadhaar-details').getByText('Anitha Rao',{exact:true}).waitFor();
}
export async function consentToSave(page,{telugu=false}={}){
  await page.getByRole('checkbox',{name:telugu?'స్కాన్ వివరాలను కార్డుదారుతో నిర్ధారించాను.':'I checked the extracted details with the card holder.'}).check();
  await page.getByRole('checkbox',{name:telugu?'ఇవి కల్పిత వివరాలని నిర్ధారించి నమూనా నమోదు కోసం సమ్మతిస్తున్నాను.':'I confirm these are synthetic details and give sample registration consent.'}).check();
}
