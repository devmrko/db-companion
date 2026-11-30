import {t} from './i18n.mjs';
export function choiceRows(current,values){
 const rows=[...new Set(values.filter(value=>typeof value==='string'&&value.length))].map(value=>({value,label:value,observed:true}));
 if(current&&!rows.some(row=>row.value===current))rows.unshift({value:current,label:current+' · '+t('choiceInput.current','현재 값 · 조회 후보와 별도'),observed:false});
 return rows;
}
/** Uses textContent only. Changing a choice only edits the local field. */
export function choiceInput(input,values,label){
 const doc=input.ownerDocument,select=doc.createElement('select'),manual='__manual__';select.className='form-select';select.setAttribute('aria-label',label);select.dataset.choiceInput='';input.before(select);input.setAttribute('aria-label',label+' · '+t('choiceInput.manual','직접 입력'));
 const render=()=>{select.replaceChildren();for(const row of [{value:'',label:t('choiceInput.choose','조회된 값 선택')},...choiceRows(input.value,values),{value:manual,label:t('choiceInput.manual','직접 입력')}]){const option=doc.createElement('option');option.value=row.value;option.textContent=row.label;select.append(option);}select.value=input.value;input.hidden=true;};
 const change=()=>{input.hidden=select.value!==manual;if(input.hidden){input.value=select.value;input.dispatchEvent(new Event('input',{bubbles:true}));}else input.focus();};select.addEventListener('change',change);render();
 return {select,sync:render,dispose(){select.removeEventListener('change',change);select.remove();}};
}
