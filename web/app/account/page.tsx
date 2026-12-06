import type { Metadata } from "next";
import AccountView from "@/components/exchange/AccountView";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default function AccountPage() {
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Account</span>
        <h1>Your account.</h1>
      </header>
      <AccountView />
    </>
  );
}
