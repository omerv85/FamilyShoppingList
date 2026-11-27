import { COLOR_KEYS, PALETTE, type ColorKey } from "../../shared/palette";
import { CheckIcon } from "../icons";
import { initialOf } from "./MemberBadge";

const COLOR_NAMES: Record<ColorKey, string> = {
  orange: "Orange",
  blue: "Blue",
  teal: "Teal",
  purple: "Purple",
  pink: "Pink",
  green: "Green",
  amber: "Amber",
  slate: "Slate",
};

type Props = {
  value: ColorKey | null;
  onChange: (color: ColorKey) => void;
  takenBy: Map<ColorKey, string>; // color → name of the member who has it
  legend: string;
};

// 8 color swatches; colors other members already have are faded, show their initial, and can't be picked.
export function ColorPicker({ value, onChange, takenBy, legend }: Props) {
  return (
    <fieldset className="color-picker">
      <legend>{legend}</legend>
      <div className="swatches">
        {COLOR_KEYS.map((key) => {
          const owner = takenBy.get(key);
          const selected = value === key && !owner;
          return (
            <button
              key={key}
              type="button"
              className={`swatch${selected ? " selected" : ""}`}
              style={{ background: PALETTE[key] }}
              disabled={!!owner}
              aria-pressed={selected}
              aria-label={owner ? `${COLOR_NAMES[key]}, taken by ${owner}` : COLOR_NAMES[key]}
              onClick={() => onChange(key)}
            >
              {selected && <CheckIcon size={24} strokeWidth={3} />}
              {owner && <span aria-hidden="true">{initialOf(owner)}</span>}
            </button>
          );
        })}
      </div>
      <p className="muted small">Faded colors belong to other family members.</p>
    </fieldset>
  );
}

export function firstFreeColor(takenBy: Map<ColorKey, string>): ColorKey | null {
  return COLOR_KEYS.find((k) => !takenBy.has(k)) ?? null;
}

// Example row showing how the person's items will look.
export function ItemPreview({ name, color, sample }: { name: string; color: ColorKey | null; sample: string }) {
  return (
    <div className="item-preview" aria-hidden="true">
      <span className="check" />
      <span className="item-name" dir="auto">
        {sample}
      </span>
      <span className="badge" style={{ width: 28, height: 28, background: color ? PALETTE[color] : "#8a857a" }}>
        {name.trim() ? initialOf(name) : "?"}
      </span>
    </div>
  );
}
