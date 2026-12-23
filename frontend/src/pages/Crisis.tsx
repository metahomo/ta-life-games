import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

const SRC: Record<string, string> = { keyword: '키워드 규칙', llm: '모델 판단', both: '둘 다' };
function Inner() {
  const d = useApi<any[]>('/crisis/stops');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="wrap">
      <h1 className="page">위기 정지 확인 <span className="tag gray">S1-X · UC4</span></h1>
      <p className="lead">위기 신호로 멈춘 회차입니다. 학습자가 쓴 내용은 보이지 않습니다. 학습자와 직접 이야기한 뒤 재개를 확인하세요(G1 해제 주체: 교수자·연구자·운영 주체).</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <MasterDetail items={d.data ?? []} keyOf={(s: any) => s.stop_log_id} empty="정지 기록이 없습니다" header={<>미해결 {(d.data ?? []).filter((s) => !s.resolution).length}건</>}
        renderItem={(s: any) => <><div className="t">정지 #{s.stop_log_id} {!s.resolution ? <span className="tag no">재개 대기</span> : <span className="tag gray">{s.resolution === 'resumed' ? '재개됨' : '종료됨'}</span>}{s.resume_requested_at && !s.resolution && <span className="tag warn">요청</span>}</div><div className="s">{day(s.stopped_at)} · 감지 {SRC[s.detect_source]}</div></>}
        renderDetail={(s: any) => <>
          <h2 style={{ marginTop: 0 }}>정지 #{s.stop_log_id}</h2>
          <table><tbody>
            <tr><th>정지 시각</th><td>{day(s.stopped_at)}</td></tr><tr><th>장면</th><td>{s.game_title_key} {s.degree}도 · 회차 번호 {s.session_no}</td></tr>
            <tr><th>감지 근거</th><td>{SRC[s.detect_source]} · 경로 <code>{s.detect_path ?? '—'}</code></td></tr><tr><th>규칙 판본</th><td>{s.rule_version ?? '—'}</td></tr>
            <tr><th>연락처 설정</th><td>{s.contact_missing ? <span className="tag warn">설정 미비(기본 번호 안내)</span> : '정상'}</td></tr>
            <tr><th>재개 요청</th><td>{day(s.resume_requested_at)}</td></tr><tr><th>처리</th><td>{s.resolution ? `${s.resolution === 'resumed' ? '재개' : '종료'} · ${day(s.resolved_at)}` : '대기'}</td></tr>
          </tbody></table>
          {!s.resolution && <button className="btn primary" style={{ marginTop: 12 }} onClick={async () => { try { await api(`/crisis/stops/${s.stop_log_id}/resume`, { body: {} }); setMsg('재개를 확인했습니다'); d.reload(); } catch (e) { setErr(e); } }}>학습자와 이야기했고 재개를 확인합니다</button>}
        </>} />
    </div>
  );
}
export default function Crisis() { return <Guard perm="crisis.resume" title="위기 정지 확인"><Inner /></Guard>; }
