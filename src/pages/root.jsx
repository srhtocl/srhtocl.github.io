import { Outlet } from "react-router-dom";
import React from "react";
import { Header } from "../components/header";
import BottomNav from "../components/bottom-nav";
import { useAuth } from "../context/auth-context";
import { Toaster } from "react-hot-toast";

import ScrollToTop from "../components/scroll-to-top";

export default function Root() {
	const authContext = useAuth();

	return (
		<React.Fragment>
			<ScrollToTop />
			<Header />
			<Toaster position="top-center" toastOptions={{ duration: 3000 }} />

			{/* h-dvh: mobilde görünen alan kadar (adres çubuğu dahil hesaplanan 100vh'den taşmaz);
			    desteklemeyen tarayıcılarda h-screen (100vh) geçerli kalır */}
			<main id="main" className={`flex flex-col w-screen h-screen supports-[height:100dvh]:h-dvh overflow-hidden ${authContext.user ? 'pt-16 pb-16' : ''}`}>
				<Outlet />
			</main>

			<BottomNav />

		</React.Fragment>
	);
}