/**
 * @file home.jsx
 * @description Kişisel ana sayfa. Profil slider, biyografi ve mesaj sayfasına yönlendirme içerir.
 *
 * @dependencies
 * - src/context/profile-context (profil verisi)
 * - src/components/profile-slider (swipe ile değişen tek kart profil fotoğrafı görünümü)
 *
 * @date 2026-07-20
 */

import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiMessageSquare } from "react-icons/fi";
import { useProfileContext } from "../context/profile-context";
import { useAuth } from "../context/auth-context";
import ProfileSlider, { PROFILE_CARD_WIDTH } from "../components/profile-slider";
import HomeBackdrop from "../components/home-backdrop";

// Sağ alttaki "Mesaj Gönder" butonu şimdilik gizli; tekrar göstermek için true yap.
const SHOW_MESSAGE_FAB = false;

export default function Home() {
    const { profile, profileLoading } = useProfileContext();
    const { user } = useAuth();

    // Veri gelir gelmez içerik aniden "patlamasın" diye yumuşak bir fade-in.
    const [showContent, setShowContent] = useState(false);
    useEffect(() => {
        if (!profileLoading) {
            const id = requestAnimationFrame(() => setShowContent(true));
            return () => cancelAnimationFrame(id);
        }
    }, [profileLoading]);

    return (
        // touch-none + overscroll-none: ana sayfada dokunarak kaydırma / çekip yenileme olmaz.
        // container-type: size: profil kartı bu bölümün boyutuna göre (cqw/cqh) sığdırılır.
        <section className="relative flex flex-col w-full h-full justify-center items-center overflow-hidden touch-none overscroll-none [container-type:size]">

            {/* Background Atmosphere (tam ekran görüntüleyici de aynısını kullanır) */}
            <HomeBackdrop className="absolute inset-0" />

            {/* Main Content — p-4 (16px): kart kenarlardan en az 16px içeride kalır */}
            <div className="relative z-10 flex flex-col items-center justify-center p-4 text-center max-w-4xl w-full">

                {/* Profile Slider */}
                {profileLoading ? (
                    <div className="flex justify-center">
                        <div
                            className="aspect-[9/16] rounded-xl bg-slate-200/70 animate-pulse"
                            style={{ width: PROFILE_CARD_WIDTH }}
                        />
                    </div>
                ) : (
                    profile.photoURLs?.length > 0 && (
                        <div
                            className={`w-full transition-opacity duration-700 ease-out ${showContent ? "opacity-100" : "opacity-0"}`}
                        >
                            <ProfileSlider images={profile.photoURLs} />
                        </div>
                    )
                )}

                {/* Typography Section */}
                {!profileLoading && profile.bio && (
                    <div
                        className={`mt-12 space-y-6 transition-opacity duration-700 ease-out ${showContent ? "opacity-100" : "opacity-0"}`}
                    >
                        <p className="text-2xl md:text-3xl text-slate-700 font-['Marck_Script'] tracking-wide max-w-2xl mx-auto leading-relaxed drop-shadow-sm select-none">
                            {profile.bio}
                        </p>
                    </div>
                )}

            </div>

            {/* FAB — sadece giriş yapılmamışsa göster (şimdilik kapalı: SHOW_MESSAGE_FAB) */}
            {SHOW_MESSAGE_FAB && !user && (
                <div className="fixed bottom-0 left-0 w-full z-30 p-4 pointer-events-none">
                    <div className="w-full max-w-2xl mx-auto flex justify-end pointer-events-none">
                        <div className="p-2 pointer-events-auto">
                            <Link
                                to="/message"
                                className="flex items-center justify-center w-12 h-12 bg-white text-slate-800 border border-slate-200 rounded-xl shadow-md hover:bg-slate-50 transition-all active:scale-95"
                                aria-label="Mesaj Gönder"
                            >
                                <FiMessageSquare size={20} />
                            </Link>
                        </div>
                    </div>
                </div>
            )}

        </section>
    );
}