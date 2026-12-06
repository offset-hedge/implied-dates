import type { Metadata } from "next";
import AccountView from "@/components/exchange/AccountView";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default function AccountPage() {
  return (
    <>
      <h1>Account</h1>
      <AccountView />
    </>
  );
}
