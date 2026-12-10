import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

export function Switch(props: Omit<SwitchPrimitive.Root.Props, "children" | "className">) {
  return (
    <SwitchPrimitive.Root
      {...props}
      className="inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full bg-field-line p-[2px] outline-hidden motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus data-checked:bg-accent data-disabled:opacity-50"
    >
      <SwitchPrimitive.Thumb className="size-[16px] shrink-0 rounded-full bg-text-1 motion-safe:transition-transform data-checked:translate-x-full data-checked:bg-tab rtl:data-checked:-translate-x-full" />
    </SwitchPrimitive.Root>
  );
}
