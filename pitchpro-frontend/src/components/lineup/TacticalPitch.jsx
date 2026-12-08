import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../utils/format';

/**
 * 2D Minimalist Vector Tactical Pitch (Section 9.3 D)
 * - Light mode: bg-emerald-800/15, chalk lines stroke-slate-300
 * - Dark mode: bg-emerald-950/40, chalk lines stroke-emerald-500/25
 * - Supports Desktop drag & drop + Mobile/Keyboard tap-to-assign/swap
 */
export function TacticalPitch({
  slots,
  assignments, // array of { slotIndex, playerId, shirtNumber, playerName, primaryPosition, secondaryPositions, fitnessStatus, isSuspended }
  selectedSlotIndex,
  onSelectSlot,
  onDropPlayerToSlot,
  editable = false,
  draggingPlayerId,
  onDragPlayerChange,
}) {
  const [hoveredSlot, setHoveredSlot] = useState(null);
  const [landed, setLanded] = useState({ index: null, serial: 0 });
  const getShortName = (fullName = '') => {
    const parts = fullName.trim().split(/\s+/);
    if (parts.length <= 1) return fullName;
    return `${parts[0][0]}. ${parts[parts.length - 1]}`;
  };

  return (
    <div
      className={cn(
        'relative mx-auto w-full max-w-[560px] select-none overflow-hidden rounded-xl border',
        'border-slate-200 bg-emerald-800/15 dark:border-emerald-800/40 dark:bg-emerald-950/40',
        'aspect-[3/4]'
      )}
    >
      {/* Minimalist 2D Vector Pitch SVG Markings */}
      <svg
        viewBox="0 0 300 400"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full stroke-slate-300 dark:stroke-emerald-500/25"
        fill="none"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        {/* Outer touchline */}
        <rect x="12" y="12" width="276" height="376" rx="2" />
        {/* Halfway line */}
        <line x1="12" y1="200" x2="288" y2="200" />
        {/* Center circle & spot */}
        <circle cx="150" cy="200" r="36" />
        <circle cx="150" cy="200" r="2.2" className="fill-slate-300 dark:fill-emerald-500/30" />

        {/* Top Penalty Area (Attacking) */}
        <rect x="75" y="12" width="150" height="58" />
        <rect x="112" y="12" width="76" height="22" />
        <path d="M122 70 A34 34 0 0 0 178 70" />

        {/* Bottom Penalty Area (Defending / GK) */}
        <rect x="75" y="330" width="150" height="58" />
        <rect x="112" y="366" width="76" height="22" />
        <path d="M122 330 A34 34 0 0 1 178 330" />

        {/* Corner arcs */}
        <path d="M12 20 A8 8 0 0 0 20 12" />
        <path d="M280 12 A8 8 0 0 0 288 20" />
        <path d="M12 380 A8 8 0 0 1 20 388" />
        <path d="M280 388 A8 8 0 0 1 288 380" />
      </svg>

      {/* Player Nodes on Pitch */}
      {slots.map((slot, index) => {
        const assigned = assignments[index];
        const isGkSlot = slot.role === 'GK';
        const isSelected = selectedSlotIndex === index;

        const outOfPosition =
          assigned &&
          assigned.primaryPosition !== slot.role &&
          !(assigned.secondaryPositions || []).includes(slot.role);

        const hasWarningDot =
          assigned &&
          (assigned.fitnessStatus === 'INJURED' || assigned.isSuspended || outOfPosition);

        return (
          <button
            key={index}
            type="button"
            onClick={() => onSelectSlot?.(index)}
            onDragEnter={() => { if (editable && draggingPlayerId) setHoveredSlot(index); }}
            onDragLeave={() => setHoveredSlot((current) => current === index ? null : current)}
            onDragOver={(e) => {
              if (!editable) return;
              e.preventDefault();
            }}
            onDrop={(e) => {
              if (!editable) return;
              e.preventDefault();
              const playerId = e.dataTransfer.getData('text/playerId');
              const fromSlot = e.dataTransfer.getData('text/fromSlot');
              setHoveredSlot(null);
              const accepted = onDropPlayerToSlot?.({
                targetSlotIndex: index,
                playerId: playerId || null,
                fromSlotIndex: fromSlot !== '' ? Number(fromSlot) : null,
              });
              if (accepted) setLanded((current) => ({ index, serial: current.serial + 1 }));
            }}
            draggable={editable && Boolean(assigned)}
            onDragStart={(e) => {
              if (!editable || !assigned) return;
              onDragPlayerChange?.(assigned.playerId);
              e.dataTransfer.setData('text/fromSlot', String(index));
              e.dataTransfer.setData('text/playerId', assigned.playerId);
            }}
            style={{
              left: `${slot.x}%`,
              top: `${slot.y}%`,
            }}
            aria-label={
              assigned
                ? `Vị trí ${slot.role}: ${assigned.playerName} số áo ${assigned.shirtNumber}`
                : `Vị trí trống ${slot.role}`
            }
            className={cn(
              'pitch-slot group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:outline-none',
              editable ? 'cursor-pointer' : 'cursor-default'
            )}
          >
            {/* Circular Shirt Badge */}
            <div
              className={cn(
                'relative flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border-2 font-mono text-sm sm:text-base font-bold tabular-nums transition-transform',
                assigned
                  ? isGkSlot
                    ? 'border-amber-200 bg-amber-500 text-slate-950 shadow-sm dark:border-amber-300'
                    : 'border-white bg-emerald-600 text-white shadow-sm dark:border-slate-900 dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-dashed border-slate-400 bg-white/80 text-slate-500 dark:border-emerald-400/50 dark:bg-slate-900/80 dark:text-slate-300',
                isSelected && 'ring-4 ring-emerald-400/70 scale-105',
                editable && 'group-hover:scale-105',
                editable && draggingPlayerId && 'pitch-drop-target',
                hoveredSlot === index && draggingPlayerId && 'pitch-drop-hover'
              )}
            >
              {landed.index === index && <span key={landed.serial} className="pitch-drop-success pointer-events-none absolute inset-0 rounded-full" aria-hidden="true" />}
              {assigned ? assigned.shirtNumber : '+'}

              {/* Status indicator dot (red for injured/suspended, yellow for out-of-position) */}
              {hasWarningDot && (
                <span
                  title={
                    assigned.fitnessStatus === 'INJURED' || assigned.isSuspended
                      ? 'Không đủ điều kiện thi đấu'
                      : 'Chơi trái vị trí sở trường'
                  }
                  className={cn(
                    'absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white dark:border-slate-900',
                    assigned.fitnessStatus === 'INJURED' || assigned.isSuspended
                      ? 'bg-red-600'
                      : 'bg-yellow-400'
                  )}
                />
              )}
            </div>

            {/* Player Name & Role Label */}
            <div className="mt-1 flex items-center gap-1 rounded-md bg-slate-900/85 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-white backdrop-blur-xs dark:bg-slate-950/90">
              <span className="font-mono text-emerald-400">{slot.role}</span>
              <span className="max-w-[78px] truncate">
                {assigned ? getShortName(assigned.playerName) : 'Trống'}
              </span>
              {outOfPosition && (
                <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-yellow-400" aria-hidden="true" />
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

