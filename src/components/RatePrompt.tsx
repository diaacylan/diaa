import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { PLAY_URL } from '../utils/share';

const KEY = 'dolariraq_rate_state';
const DAY = 86400000;
const MIN_OPENS = 6; // عدد مرات الفتح قبل أول طلب
const MIN_DAYS = 3; // أيام منذ أول فتح
const SNOOZE_DAYS = 21; // الانتظار بعد «لاحقاً»
const MAX_ASKS = 2; // أقصى عدد مرات الظهور

interface State {
  first: number;
  opens: number;
  asks: number;
  last: number;
  done: boolean;
}

const read = (): State => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      first: Number(s.first) || Date.now(),
      opens: Number(s.opens) || 0,
      asks: Number(s.asks) || 0,
      last: Number(s.last) || 0,
      done: !!s.done,
    };
  } catch {
    return { first: Date.now(), opens: 0, asks: 0, last: 0, done: false };
  }
};
const write = (s: State) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
};

/** بطاقة طلب تقييم هادئة: تظهر بعد استخدام فعلي، وبحد أقصى مرتين، ولا تتكرر بعد التقييم أو الرفض. */
export const RatePrompt: React.FC = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const s = read();
    s.opens += 1;
    write(s);
    if (s.done || s.asks >= MAX_ASKS) return;
    if (s.opens < MIN_OPENS || Date.now() - s.first < MIN_DAYS * DAY) return;
    if (s.last && Date.now() - s.last < SNOOZE_DAYS * DAY) return;
    // تأخير كافٍ حتى لا تتزاحم مع نافذة الإشعارات وإعلان فتح التطبيق
    const t = setTimeout(() => setShow(true), 9000);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  const close = (done: boolean) => {
    const s = read();
    s.asks += 1;
    s.last = Date.now();
    s.done = done || s.done;
    write(s);
    setShow(false);
  };
  const rate = () => {
    close(true);
    window.open(PLAY_URL, '_blank', 'noopener');
  };

  return (
    <div className="fixed inset-x-0 z-40 px-4" style={{ bottom: 'calc(var(--safe-bottom) + 84px)' }} role="dialog">
      <div className="screen-enter mx-auto flex max-w-[520px] items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-lg">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Star size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-extrabold text-ink">هل أفادك التطبيق؟</p>
          <p className="text-xs text-muted">تقييمك على Google Play يساعد غيرك على الوصول إليه.</p>
          <div className="mt-2 flex gap-4 text-[13px] font-bold">
            <button onClick={rate} className="text-brand">قيّم الآن</button>
            <button onClick={() => close(false)} className="text-muted">لاحقاً</button>
          </div>
        </div>
      </div>
    </div>
  );
};
