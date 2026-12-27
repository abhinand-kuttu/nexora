import { redirect } from "next/navigation";

export default function BookingsPage() {
  redirect("/dashboard/customers?tab=bookings");
}
