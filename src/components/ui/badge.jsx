import * as React from "react"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "cap transition-colors",
  { variants: { variant: {
    default: "border-line bg-surface text-inksoft",
    secondary: "border-line bg-subtle text-inksoft",
    success: "border-green/40 bg-green-soft text-green",
    warning: "border-gold/40 bg-gold-soft text-gold",
    destructive: "border-red/40 bg-red-soft text-red",
    violet: "border-lapangan/40 bg-lapangan-soft text-lapangan-dark",
    outline: "border-line text-inksoft",
  } }, defaultVariants: { variant: "default" } }
)
function Badge({ className, variant, ...props }) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}
export { Badge, badgeVariants }
