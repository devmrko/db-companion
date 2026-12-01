/** UI guidance only; the server independently authorizes every DDS management action. */
export const adminContext=root=>root?.dataset?.adminContext==='true';
export const canManageKind=(root,kind)=>kind==='ROLE'?root?.dataset?.roleAllowed==='true':kind==='GRANT'||adminContext(root);
export function setRoleCapability(root,capabilities){root.dataset.roleAllowed=String(capabilities?.canCreateRole===true);}
export function capabilitySummary(value,label){return [label(value.canCreateRole?'roleCapabilityReady':'roleCapabilityMissing'),label(value.canCreateGrant?'grantCapabilityReady':'grantCapabilityMissing'),label(value.canAdministerGrant?'administerCapabilityReady':'administerCapabilityMissing')].join(' · ');}
export function requireAdminContext(root) {
  if(adminContext(root))return true;
  root.querySelectorAll('input,select,button,fieldset').forEach(control=>control.disabled=true);
  return false;
}
