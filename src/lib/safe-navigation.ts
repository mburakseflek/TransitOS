export function safeInternalPath(value:unknown,fallback="/transitos/dashboard"){
  if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//")||/[\\\u0000-\u0020\u007f]/.test(value))return fallback;
  try{const url=new URL(value,"https://internal.invalid");return url.origin==="https://internal.invalid"?url.pathname+url.search+url.hash:fallback;}catch{return fallback;}
}
