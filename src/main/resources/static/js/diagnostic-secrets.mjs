// Keep the explicit credential formats in sync with DiagnosticSecrets.java.
// credential_name, max_tokens and normal questions about access remain valid.
const material=/(?:^|[^a-z0-9_$#])(?:password|passwd|pwd|secret|(?:client|access)[ _-]?secret|(?:secret[ _-]?)?access[ _-]?key|secret[ _-]?key|(?:access[ _-]?|refresh[ _-]?|id[ _-]?)?token|authorization|cookie|api[ _-]?key|private[ _-]?key|credential|wallet|oracle[ _-]?(?:password|wallet(?:[ _-]?path)?)|비밀번호|암호|인증[ ]?토큰|액세스[ ]?토큰)["']?\s*[:=]|\bBearer\s+[a-z0-9._~+/=-]{8,}|-----BEGIN [^-\r\n]*(?:PRIVATE KEY|CERTIFICATE)-----|\beyJ[\w-]{8,}\.[\w-]+\.[\w-]+|\bidentified\s+by\s+\S/i;
export const containsSecret=value=>material.test(String(value??'').replace(/\\+"/g,'"'));

const maskKnown=value=>String(value??'')
  .replace(/-----BEGIN [^-]*(?:PRIVATE KEY|CERTIFICATE)[^-]*-----[\s\S]*?-----END [^-]*(?:PRIVATE KEY|CERTIFICATE)[^-]*-----/gi,'[REDACTED PEM]')
  .replace(/(^\s*(?:authorization|cookie)\s*:\s*).*$|("(?:authorization|cookie|password|passwd|secret|token|credential|private[_ -]?key|wallet|api[_ -]?key|oracle[_ -]?(?:password|wallet(?:[_ -]?path)?))"\s*:\s*)"(?:\\.|[^"\\])*"/gim,(all,header,jsonKey)=>header?`${header}[REDACTED]`:`${jsonKey}"[REDACTED]"`)
  .replace(/(^\s*(?:password|passwd|secret|token|credential|private[ _-]?key|wallet|api[_ -]?key|oracle[_ -]?(?:password|wallet(?:[_ -]?path)?))\s*[:=]\s*)(?:"[^"]*"|'[^']*'|.*)$/gim,'$1[REDACTED]');

export function redactDiagnostic(value){
  const masked=maskKnown(value);
  if(!containsSecret(masked))return masked;
  // Preserve unrelated lines in a report. Remove the whole line for inline or unfamiliar values.
  return masked.split('\n').map(line=>containsSecret(line.replace(/\b[a-z_ -]{1,32}"?\s*[:=]\s*"?\[REDACTED\]/gi,''))?'[REDACTED]':line).join('\n');
}
