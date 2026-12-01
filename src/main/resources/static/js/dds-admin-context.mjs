/** UI guidance only; the server independently authorizes every DDS management action. */
export const adminContext=root=>root?.dataset?.adminContext==='true';
export const canManageKind=(root,kind)=>kind==='GRANT'||adminContext(root);
export function requireAdminContext(root) {
  if(adminContext(root))return true;
  root.querySelectorAll('input,select,button,fieldset').forEach(control=>control.disabled=true);
  return false;
}
