export const config = {
  api: 'https://api.github.com',
  owner: 'marufndc15',
  repo: 'notes-pdf',
  // Where the encrypted PDFs can be downloaded. catalog.json passes it on to the app.
  storage: 'https://github.com/marufndc15/notes-pdf/releases/download/',
  // The address of relay/worker.js. Without one, the PDFs go into the repo itself, in pieces.
  relay: 'https://notes-relay.maruf-ndc15.workers.dev',
  // The address of relay/local.mjs, for PDFs that are too big for Cloudflare.
  bigRelay: 'http://127.0.0.1:8124',
  // Locks the PDFs. It cannot open them, so everybody may see it.
  publicKey: 'MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA0B3sr3Fl3NAFwYhAegWyhru1uDuaanu0pLzLHMAUtfwJPor+RRBcD68JOTRYijZptJRYnD/s/+DVU+JO6ndBNGxx8fQ4v8G0WEx9ccD9sNl0eL+lSGFsoDdHFvSyhl4eX3Ntl5gTN5m2j0QW4tvBpSxKYx+AY2LmpKekrOZSm9UDsGfECRUvyg0b7iTR6B3fUCDCPZwGtfrFxUzB5nWXKJG3Rzy1rQIBGx2r9y3Bu5aD2pLm8yTfbwwwdkjfEb8fnvOtj9YecBvDkRIwZLbbXwXIowGucU/UFrrpBVqmoQCuf5HybamCDP21n/d6WfHA75JMb34BCbUzwQ/BodeLnTMk6slaMsiWXnk9DncvEzQe8JCfWWkmQoeh7pAX5lzfDkBStHG4pGumlgSX+wgOnUAheUrPZvl7tEWTHw2oQWllI3hTIv+IAyiLEqBJS3N4TR2lY5YeAZTiu6WgGcvTFf+X3LIGaohHvTDIlwDRpuH/WCeAvhXVpkUmHwr6rUNpAgMBAAE=',
};
