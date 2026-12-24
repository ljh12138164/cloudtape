import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
}

interface UiSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  id?: string;
  className?: string;
}

export function UiSelect({ value, onValueChange, options, ariaLabel, id, className }: UiSelectProps) {
  const selectedLabel = options.find((opt) => opt.value === value)?.label ?? options[0]?.label ?? "";

  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        className={className ? `ct-select-trigger ${className}` : "ct-select-trigger"}
      >
        <SelectPrimitive.Value placeholder={selectedLabel}>{selectedLabel}</SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={14} className="ct-select-icon" aria-hidden="true" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={5} className="ct-select-content">
          <SelectPrimitive.Viewport className="ct-select-viewport">
            {options.map((opt) => (
              <SelectPrimitive.Item key={opt.value} value={opt.value} className="ct-select-item">
                <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check size={13} aria-hidden="true" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
