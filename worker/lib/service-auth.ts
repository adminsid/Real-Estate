/** Compare bounded service credentials without a token-dependent early exit. */
export async function isServiceRequest(request: Request, secret: string | undefined) {
  const supplied=request.headers.get('Authorization') || ''
  if (!secret || supplied.length>1024) return false
  const digest=(value:string)=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  const [a,b]=await Promise.all([digest(supplied),digest(`Bearer ${secret}`)])
  const left=new Uint8Array(a),right=new Uint8Array(b)
  let different=0
  for(let index=0;index<left.length;index++)different|=left[index]^right[index]
  return different===0
}
