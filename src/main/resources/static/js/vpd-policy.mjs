const operations=[['SEL','SELECT'],['INS','INSERT'],['UPD','UPDATE'],['DEL','DELETE'],['IDX','INDEX']];

// A readable policy may have no editable draft. Prefer the flags shown in the policy list.
export function policyStatements(properties={},fallback=[]){
  if(!operations.some(([key])=>Object.hasOwn(properties,key)))return fallback;
  return operations.filter(([key])=>properties[key]==='YES').map(([,statement])=>statement);
}
