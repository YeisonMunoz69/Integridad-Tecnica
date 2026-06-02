import { useEffect, useRef, useState } from 'react';

export default function GlassRadioGroup({ name, items, value, onChange }) {
  const groupRef = useRef(null);
  const [glider, setGlider] = useState({ left: 0, width: 0 });

  useEffect(() => {
    if (!groupRef.current) return;
    const idx = items.findIndex(i => i.id === value);
    if (idx < 0) { setGlider({ left: 0, width: 0 }); return; }
    const labels = groupRef.current.querySelectorAll('label');
    if (!labels[idx]) return;
    const groupRect = groupRef.current.getBoundingClientRect();
    const labelRect = labels[idx].getBoundingClientRect();
    setGlider({
      left: labelRect.left - groupRect.left,
      width: labelRect.width,
    });
  }, [value, items]);

  return (
    <div className="glass-group" ref={groupRef}>
      {items.map(item => (
        <span key={item.id}>
          <input
            type="radio"
            name={name}
            id={`${name}-${item.id}`}
            checked={value === item.id}
            onChange={() => onChange(item.id)}
            onClick={() => { if (value === item.id) onChange(item.id); }}
          />
          <label htmlFor={`${name}-${item.id}`}>
            {item.label}
            {item.count != null && (
              <span className="glass-count">{item.count}</span>
            )}
          </label>
        </span>
      ))}
      {value && glider.width > 0 && (
        <div
          className="glass-glider"
          style={{ transform: `translateX(${glider.left}px)`, width: glider.width }}
        />
      )}
    </div>
  );
}
