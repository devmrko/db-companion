package com.dbcompanion.common.db;

import com.dbcompanion.common.i18n.UiMessages;

/** Fixed recovery guidance; never echoes exception messages, submitted credentials or JDBC URLs. */
public final class LoginFailure {
    private LoginFailure() {}
    public static String message(Throwable error){
        int code=OracleErrorDetails.firstCode(error);
        String reason=switch(code){
            case 1017->"credentials";
            case 28000->"locked";
            case 28001->"expired";
            case 1045,1031->"privilege";
            case 1013,12170,18730->"timeout";
            case 12154,12514,12541,12545,17002,28759->"network";
            default->"unknown";
        };
        return UiMessages.text("login.failure."+reason,"접속 준비를 완료하지 못했습니다. Wallet·서비스·DB 상태를 확인하고 관리자에게 문의해 주세요.")
                +(code>0?" (ORA-"+String.format(java.util.Locale.ROOT,"%05d",code)+")":"");
    }
}
