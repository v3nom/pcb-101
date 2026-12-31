import { Icon } from "./bits";

interface Props<T extends string> {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onPick(id: T): void;
}

export function ToolPicker<T extends string>({ label, options, value, onPick }: Props<T>) {
  return (
    <div class="tool-picker no-print">
      <label>
        <span>{label}</span>
        <select value={value} onChange={e => onPick(options[e.currentTarget.selectedIndex].id)}>
          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <Icon d="M6 9l6 6 6-6" />
      </label>
      <div role="group" aria-label={label}>
        {options.map(o => (
          <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
