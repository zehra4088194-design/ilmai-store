import test from "node:test";
import assert from "node:assert/strict";
import {studyClaims,studyIdentity} from "./study-claims";
test("Require verified issuer, audience, unique identifier and short lifetime",()=>{
  const input={iss:"https://ilmai.study",aud:"https://ilmai.store",sub:crypto.randomUUID(),jti:crypto.randomUUID(),
    email:"person@example.org",email_verified:true,iat:1000,exp:121000};
  const c=studyClaims(input,2000);
  assert.ok(c);
  for(const bad of [{iss:"other"},{aud:"other"},{email_verified:false},{jti:undefined},{exp:2000},{exp:121001}]){
    assert.equal(studyClaims({...input,...bad},2000),null);
  }
  const user={email:c.email,email_confirmed_at:"verified",app_metadata:{}};
  assert.equal(studyIdentity(c,user),false);
  assert.equal(studyIdentity(c,{...user,app_metadata:{store_study_subject:c.sub}}),true);
});
