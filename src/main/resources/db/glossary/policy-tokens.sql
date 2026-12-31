DECLARE
  tokens CTX_DOC.TOKEN_TAB;
  result JSON_ARRAY_T := JSON_ARRAY_T();
  item JSON_OBJECT_T;
  idx BINARY_INTEGER;
BEGIN
  CTX_DOC.POLICY_TOKENS(
    policy_name => 'DBC_BT_KO_POLICY',
    document => ?,
    restab => tokens,
    format => 'TEXT'
  );
  IF tokens.COUNT > 256 THEN
    RAISE_APPLICATION_ERROR(-20001, 'Token limit');
  END IF;
  idx := tokens.FIRST;
  WHILE idx IS NOT NULL LOOP
    item := JSON_OBJECT_T();
    item.put('token', tokens(idx).token);
    item.put('offset', tokens(idx).offset);
    item.put('length', tokens(idx).length);
    result.append(item);
    idx := tokens.NEXT(idx);
  END LOOP;
  ? := result.to_clob();
END;
