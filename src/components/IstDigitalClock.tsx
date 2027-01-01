import { useEffect, useState } from 'react';

interface IstDigitalClockProps {
  compact?: boolean;
}

interface IstTimeState {
  hours: string;
  minutes: string;
  seconds: string;
  ampm: string;
  dateLabel: string;
}

function readIstTime(): IstTimeState {
  const now = new Date();
  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour12: true,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);

  let hours = '00';
  let minutes = '00';
  let seconds = '00';
  let ampm = 'AM';

  for (const part of timeParts) {
    if (part.type === 'hour') hours = part.value;
    if (part.type === 'minute') minutes = part.value;
    if (part.type === 'second') seconds = part.value;
    if (part.type === 'dayPeriod') ampm = part.value.toUpperCase();
  }

  const dateLabel = now.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return { hours, minutes, seconds, ampm, dateLabel };
}

export function IstDigitalClock({ compact = false }: IstDigitalClockProps) {
  const [time, setTime] = useState<IstTimeState>(() => readIstTime());

  useEffect(() => {
    setTime(readIstTime());
    const timer = window.setInterval(() => setTime(readIstTime()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className={`ist-clock-glass select-none w-full flex flex-col items-center justify-center text-center ${
        compact ? 'rounded-2xl px-4 py-3' : 'rounded-3xl p-5 sm:p-7'
      }`}
      aria-label={`Current IST time ${time.hours}:${time.minutes}:${time.seconds} ${time.ampm}`}
    >
      <div className="flex items-baseline justify-center gap-1 sm:gap-1.5 my-1 relative z-10">
        <span
          className={`ist-clock-font ist-clock-neon font-black text-white tracking-wider leading-none ${
            compact ? 'text-3xl' : 'text-4xl sm:text-5xl'
          }`}
        >
          {time.hours}
        </span>
        <span
          className={`ist-clock-font font-bold text-red-500 animate-pulse leading-none ${
            compact ? 'text-2xl' : 'text-3xl sm:text-4xl'
          }`}
        >
          :
        </span>
        <span
          className={`ist-clock-font ist-clock-neon font-black text-white tracking-wider leading-none ${
            compact ? 'text-3xl' : 'text-4xl sm:text-5xl'
          }`}
        >
          {time.minutes}
        </span>
        <div className="flex flex-col items-start ml-1.5 sm:ml-2">
          <span
            className={`ist-clock-font font-bold text-red-500 leading-none mb-0.5 ${
              compact ? 'text-xs' : 'text-sm sm:text-base'
            }`}
          >
            {time.ampm}
          </span>
          <span
            className={`ist-clock-font font-semibold text-gray-300 leading-none ${
              compact ? 'text-sm' : 'text-base sm:text-xl'
            }`}
          >
            {time.seconds}
          </span>
        </div>
      </div>
      <div
        className={`relative z-10 text-gray-300 font-medium tracking-wide ${
          compact ? 'mt-1.5 text-[11px]' : 'mt-3 text-xs sm:text-sm'
        }`}
      >
        {time.dateLabel}
      </div>
    </div>
  );
}
