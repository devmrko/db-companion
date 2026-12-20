import {exampleSql,msg} from './nl2sql-plan.mjs';

// Only a reference to the deployed target may enter source code. No serialized plan,
// prompt, conversation, connection settings or snapshots are accepted as source.
export function checkExportName(name){
  if(typeof name!=='string'||!/^[A-Za-z][A-Za-z0-9_$#]{0,124}$/.test(name))
    throw new Error(msg('badName','내보낼 프로필 또는 팀 이름을 확인하세요.'));
}

export function integrationFiles({profile,team},stateless=false){
  const name=team||profile;
  checkExportName(name);
  const action=team?'RUN_TEAM':'SHOWSQL',flag=team?'--run-team':'--run-showsql';
  const warning=team?'Team tools may run SQL and incur charges. Use a separate conversation ID for each user.':
    'One model call may incur charges. Review the generated SQL before executing it separately.';
  const sql=exampleSql({profile,team},{standalone:true,stateless})+" WHERE :approval = '"+action+"'";
  const binds=team?['human_input','conversation_id','approval']:['question','approval'];
  const env=team?['DB_QUESTION','DB_CONVERSATION_ID']:['DB_QUESTION'];
  const literal=JSON.stringify(sql);
  const jdbc=JSON.stringify(sql.replace(/:(question|human_input|conversation_id|approval)\b/g,'?'));
  const preview=action+' '+name+' | '+binds.join(', ');
  const sqlText=`-- ${warning}
-- Use a new connection as the target owner. Bind text values with your SQL client.
-- :${binds[0]} = DB_QUESTION
${team?'-- :conversation_id = DB_CONVERSATION_ID\n':''}-- Set :approval to ${action} only after approval.
${sql};
`;
  const python=`# Python 3.9+ · python -m pip install oracledb
# python select_ai.py                 (offline preview)
# python select_ai.py ${flag}    (approved live request)
# ${warning}
import os
import sys

SQL = ${literal}


def required(key):
    value = os.environ.get(key, "")
    if not value.strip():
        raise ValueError(key)
    return value


def main():
    if not sys.argv[1:]:
        print("${preview}")
        print(SQL)
        return
    if sys.argv[1:] != ["${flag}"]:
        raise SystemExit("Expected ${flag} for a live request")
    import oracledb
    binds = {
${env.map((key,i)=>'        "' + binds[i] + '": required("' + key + '"),').join('\n')}
        "approval": "${action}",
    }
    with oracledb.connect(user=required("DB_USER"), password=required("DB_PASSWORD"),
                          dsn=required("DB_CONNECT")) as db:
        with db.cursor() as cur:
            cur.execute(SQL, binds)
            value = cur.fetchone()[0]
            if value is None:
                raise RuntimeError()
            print(value.read() if isinstance(value, oracledb.LOB) else value)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Request failed. Check the driver, environment and target. No retry.") from None
`;
  const node=`// Node.js 20+ · npm install oracledb
// node select-ai.mjs                 (offline preview)
// node select-ai.mjs ${flag}    (approved live request)
// ${warning}
const sql = ${literal};
function required(key) {
  const value = process.env[key];
  if (!value?.trim()) throw Error(key);
  return value;
}

async function main(args) {
  if (!args.length) {
    console.log("${preview}");
    console.log(sql);
    return;
  }
  if (args.length !== 1 || args[0] !== "${flag}") throw Error("Approval required");
  const {default: oracledb} = await import("oracledb");
  const binds = {
${env.map((key,i)=>'    '+binds[i]+': required("'+key+'"),').join('\n')}
    approval: "${action}"
  };
  const db = await oracledb.getConnection({
    user: required("DB_USER"), password: required("DB_PASSWORD"), connectString: required("DB_CONNECT")
  });
  try {
    const {rows} = await db.execute(sql, binds);
    const value = rows[0][0];
    if (value == null) throw Error("Empty response");
    console.log(typeof value === "string" ? value : await value.getData());
  } finally {
    await db.close();
  }
}

main(process.argv.slice(2)).catch(() => {
  console.error("Request failed. Check approval, driver, environment and target. No retry.");
  process.exitCode = 1;
});
`;
  const java=`// JDK 21 · javac SelectAi.java
// java SelectAi                                         (offline preview)
// java -cp ".:ojdbc11.jar" SelectAi ${flag}        (approved, Windows uses ;)
// ${warning}
import java.sql.DriverManager;
import java.sql.SQLException;

public final class SelectAi {
    private static final String SQL = ${jdbc};

    private static String required(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalArgumentException(key);
        return value;
    }

    public static void main(String[] args) {
        if (args.length == 0) {
            System.out.println("${preview}");
            System.out.println(SQL);
            return;
        }
        try {
            if (args.length != 1 || !"${flag}".equals(args[0])) throw new IllegalArgumentException();
${env.map((key,i)=>'            String input'+i+' = required("'+key+'");').join('\n')}
            try (var db = DriverManager.getConnection("jdbc:oracle:thin:@" + required("DB_CONNECT"),
                     required("DB_USER"), required("DB_PASSWORD"));
                 var statement = db.prepareStatement(SQL)) {
${env.map((_,i)=>'                statement.setString('+(i+1)+', input'+i+');').join('\n')}
                statement.setString(${binds.length}, "${action}");
                try (var rows = statement.executeQuery()) {
                    if (!rows.next()) throw new SQLException();
                    String output = rows.getString(1);
                    if (output == null) throw new SQLException();
                    System.out.println(output);
                }
            }
        } catch (SQLException | RuntimeException error) {
            System.err.println("Request failed. Check approval, driver, environment and target. No retry.");
            System.exit(1);
        }
    }
}
`;
  const settings=`# Set these variables in the calling process. No file is loaded automatically.
# Use a driver-compatible Oracle Net descriptor for the same database.
# Supply DB_PASSWORD via your secret manager. Keep credentials out of source control.
DB_CONNECT=
DB_USER=
DB_QUESTION=
${team?'DB_CONVERSATION_ID=\n':''}`;
  return [
    ['sql',team?'run-team.sql':'show-sql.sql',sqlText],
    ['python','select_ai.py',python],['java','SelectAi.java',java],
    ['node','select-ai.mjs',node],['env','db.env.example',settings]
  ].map(([id,filename,content])=>({id,filename,content}));
}
