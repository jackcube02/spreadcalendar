'use client';
import { useEffect, useState, type FormEvent } from 'react';
export default function Gate() {
  const [token,setToken]=useState('');
  const [setup,setSetup]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    function readLink(){
      const h=new URLSearchParams(location.hash.slice(1));
      const secret=h.get('join')||h.get('setup')||'';
      setToken(secret);
      setSetup(h.has('setup'));
      setError('');
    }
    readLink();
    window.addEventListener('hashchange',readLink);
    return ()=>window.removeEventListener('hashchange',readLink);
  },[]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy) return;
    const form=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try {
      const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json','X-Spread-Calendar':'1'},
        body:JSON.stringify({op:token?(setup?'setup':'join'):'login',token:token||undefined,
          login:form.get('login'),password:form.get('password')})});
      if(!r.ok) {setError((await r.json() as {error:string}).error);return;}
      location.replace('/');
    } catch {setError('로그인에 실패했습니다. 연결을 확인해 주세요.');}
    finally{setBusy(false);}
  }
  return <section className="gate">
    <form onSubmit={submit} className="login-card" method="post" action="/api/auth">
      <h1 className="login-brand">spreadCalendar<span className="dots" aria-hidden="true"><i/><i/><i/></span></h1>
      <input name="login" autoComplete="username" aria-label="아이디" placeholder="id" autoCapitalize="none" spellCheck={false} maxLength={32} required/>
      <input name="password" autoComplete={token?'new-password':'current-password'} aria-label="비밀번호" type="password" placeholder="password" maxLength={128} required/>
      <button className="pill primary" type="submit" disabled={busy}>{busy?'처리 중':setup?'관리자 등록':token?'회원가입':'로그인'}</button>
      {error?<p role="alert">{error}</p>:token?<p>아이디는 영문·숫자 등 3~32자<br/>비밀번호는 10자 이상 입력해 주세요.</p>:null}
      {token && <a href="/?login=1">로그인으로 돌아가기</a>}
    </form>
  </section>;
}
