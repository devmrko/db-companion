import {t} from './i18n.mjs';

const problemStatuses={RECEIVED:['received','접수','is-received'],UNDER_REVIEW:['underReview','검토 중','is-under-review'],REVIEWED:['reviewed','검토 완료','is-reviewed'],ON_HOLD:['onHold','보류','is-on-hold']};
export const problemStatusLabel=status=>{const value=problemStatuses[status];return value?t('problemQuestion.status.'+value[0],value[1]):String(status??'—');};
export const problemStatusClass=status=>problemStatuses[status]?.[2]??'';
export const problemStorageView=state=>({
  ready:state==='READY',canSetup:state==='MISSING',
  message:state==='READY'?t('problemQuestion.storageReady','문제 질문 저장소 준비 완료 (DBC_APP_RECORD)')
    :state==='MISSING'?t('problemQuestion.storageMissing','문제 질문 저장소(DBC_APP_RECORD)가 아직 없습니다. 저장소를 준비한 후 다시 확인해 주세요.')
    :state==='MISMATCH'?t('problemQuestion.storageMismatch','DBC_APP_RECORD의 구조가 앱 요구사항과 다릅니다. 기존 테이블을 변경하지 않았습니다. 관리자에게 확인해 주세요.')
    :t('problemQuestion.storageUnavailable','문제 질문 저장소의 상태를 확인하지 못했습니다. 연결과 조회 권한을 확인한 뒤 다시 시도해 주세요.')
});
