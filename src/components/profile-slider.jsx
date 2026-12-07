/**
 * @file profile-slider.jsx
 * @description Ana sayfadaki profil fotoğrafı kartı (mobil öncelikli).
 *
 * Kullanım:
 *   <ProfileSlider images={["url1", "url2", ...]} />
 *
 * @props
 *   images {string[]} - Fotoğraf URL dizisi
 *
 * @notes
 *   - Ekranda her zaman tek kart görünür; fotoğraflar kartın içinde üst üste durur.
 *   - Kart iki modda çalışır:
 *       "sığdır" — fotoğraf kendi oranında, kırpılmadan ve çerçeveli (varsayılan)
 *       "doldur" — kart 9:16 olur, fotoğraf kartı kaplar (kırpılır)
 *     Dokunuş veya çift dokunuş (klavyede Enter / Boşluk) iki mod arasında geçiş yapar.
 *     Kartın boyutu modlar ve farklı oranlı fotoğraflar arasında animasyonla değişir.
 *   - Her iki modda swipe (yatay veya dikey; touch + mouse) ve klavye yön tuşlarıyla döngüsel
 *     geçiş: sola / yukarı → sonraki, sağa / aşağı → önceki. Yeni fotoğraf her zaman "doldur"
 *     (9:16) modunda gelir.
 *   - Fotoğraf geçişi yerinde olur (kayma yok): yeni fotoğraf eskisinin üzerinde bulanıktan
 *     netleşerek belirir; eskisi geçiş bitene kadar altta net kalır.
 *   - Kart dokunma hareketlerini kendisi yönetir (touch-action: none); sayfa kaydırılmaz.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import PropTypes from 'prop-types';

// Kart boyutu: en yakın size container'ın (home.jsx section, container-type: size) içine her
// kenardan en az CARD_MARGIN kadar boşluk kalacak şekilde, verilen orana göre sığdırılır:
//   genişlik  = min(kap genişliği − 2×boşluk, (kap yüksekliği − 2×boşluk) × oran)
//   yükseklik = min(kap yüksekliği − 2×boşluk, (kap genişliği − 2×boşluk) / oran)
// Container birimleri hesaplanan değerde px'e çözülür; iki boyut arasındaki geçiş
// interpolasyonla sorunsuz çalışır.
const CARD_MARGIN = 16; // px
const FILL_RATIO = 9 / 16;
const AVAIL_W = `(100cqw - ${CARD_MARGIN * 2}px)`;
const AVAIL_H = `(100cqh - ${CARD_MARGIN * 2}px)`;

const cardSize = (ratio) => ({
    width: `min(calc${AVAIL_W}, calc(${AVAIL_H} * ${ratio}))`,
    height: `min(calc${AVAIL_H}, calc(${AVAIL_W} / ${ratio}))`
});

// "Doldur" modundaki (9:16) kart genişliği; ana sayfadaki yükleme iskeleti de bunu kullanır.
export const PROFILE_CARD_WIDTH = `min(calc${AVAIL_W}, calc(${AVAIL_H} * ${FILL_RATIO}))`;

// Swipe sayılması için gereken mesafe ve dokunuş sayılacak en fazla hareket (px)
const SWIPE_THRESHOLD = 40;
const TAP_TOLERANCE = 8;

// Bu süre içinde gelen ikinci dokunuş yok sayılır: çift dokunuş da tek dokunuş gibi
// modu bir kez değiştirir (iki kez değiştirip başa dönmez).
const DOUBLE_TAP_MS = 300;

// Yumuşak başlayıp yumuşak biten ortak geçiş eğrisi
const SMOOTH_EASING = 'cubic-bezier(0.45, 0, 0.25, 1)';

// Yerinde bulanık geçiş, katman sırasıyla (layerOrder) yönetilir:
//   - Yeni fotoğraf en üst katmana eklenir ve bulanık + saydamdan net + opağa geçer.
//   - Önceki fotoğraf(lar) altta opak ve net kalır; yenisinin saydam / bulanık kenarlarından
//     arka plan değil önceki fotoğraf görünür (açık renkli zeminde parlama olmaz).
//   - Son geçişten PHOTO_SETTLE_MS sonra yalnızca en üstteki kalır; alttakiler, üstteki tamamen
//     opak olduğu için animasyonsuz gizlenir.
// Hızlı art arda swipe'larda da sıra korunur; her yeni fotoğraf bir öncekinin üzerine biner.
const PHOTO_FADE_MS = 900;
const PHOTO_SETTLE_MS = PHOTO_FADE_MS + 100;
const HIDDEN_PHOTO_BLUR = 'blur(16px)';
const PHOTO_IN_TRANSITION =
    `opacity ${PHOTO_FADE_MS}ms ${SMOOTH_EASING}, filter ${PHOTO_FADE_MS}ms ${SMOOTH_EASING}`;

// rank: katmanın layerOrder içindeki sırası (−1 → görünmüyor)
const photoLayerStyle = (rank) => (rank < 0
    ? { zIndex: 0, opacity: 0, filter: HIDDEN_PHOTO_BLUR, transition: 'none' }
    : { zIndex: rank + 1, opacity: 1, filter: 'blur(0px)', transition: PHOTO_IN_TRANSITION });

// Modlar arası geçiş: fotoğraflar her iki modda da kartı object-fit: cover ile doldurur;
// "sığdır" modunda kart etkin fotoğrafın kendi oranına geçer, "doldur" modunda 9:16 olur.
// Kart boyutu animasyonla değiştiği için kırpılan kenarlar yumuşakça açılır / kapanır; fotoğraf
// değişince de kart yeni orana aynı animasyonla geçer. Oran bilinmiyorsa (fotoğraf henüz
// yüklenmediyse) kart 9:16 kalır.
// "Sığdır" modunda kartın etrafında FRAME_WIDTH kalınlığında açık renk bir çerçeve olur
// (box-shadow halkası, yerleşimi etkilemez). Gölge iki modda aynıdır; iki modda da gölge sayısı
// aynı tutulur, yoksa box-shadow interpolasyonu çalışmaz.
const FRAME_WIDTH = 2; // px
const FRAME_COLOR = 'rgba(255, 255, 255, 0.85)';
const CARD_SHADOW = '0 12px 32px -16px rgba(15, 23, 42, 0.35)';
const FIT_TRANSITION = ['width', 'height', 'box-shadow']
    .map(prop => `${prop} 700ms ${SMOOTH_EASING}`)
    .join(', ');

const cardBoxStyle = (showWhole, ratio) => {
    const whole = Boolean(showWhole && ratio);
    return {
        ...cardSize(whole ? ratio : FILL_RATIO),
        boxShadow: whole
            ? `0 0 0 ${FRAME_WIDTH}px ${FRAME_COLOR}, ${CARD_SHADOW}`
            : `0 0 0 0 rgba(255, 255, 255, 0), ${CARD_SHADOW}`,
        transition: FIT_TRANSITION
    };
};

/**
 * Bir dokunuş/sürükleme hareketini sınıflandırır.
 * @returns {'tap'|'next'|'prev'|null}
 */
const resolveGesture = (start, end) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);

    if (ax < TAP_TOLERANCE && ay < TAP_TOLERANCE) return 'tap';
    if (Math.max(ax, ay) < SWIPE_THRESHOLD) return null;

    // Baskın eksen belirler: sola veya yukarı → sonraki, sağa veya aşağı → önceki
    const delta = ax >= ay ? dx : dy;
    return delta < 0 ? 'next' : 'prev';
};

const ProfileSlider = ({ images = [] }) => {
    // Görünür fotoğraf katmanları, alttan üste; sondaki etkin fotoğraf (bkz. photoLayerStyle)
    const [layerOrder, setLayerOrder] = useState([0]);
    const [showWhole, setShowWhole] = useState(true);   // true → "sığdır", false → "doldur"
    const [photoRatios, setPhotoRatios] = useState({}); // url → genişlik / yükseklik
    const gestureStart = useRef(null);                  // { x, y } — dokunuşun başlangıcı
    const lastTapAt = useRef(0);                        // son dokunuş zamanı (çift dokunuş algılama)

    const total = images.length;
    const hasMany = total > 1;
    const activeIndex = Math.min(layerOrder[layerOrder.length - 1], Math.max(total - 1, 0));
    // Etkin fotoğraf her zaman en üstte görünür (fotoğraf sayısı azalıp layerOrder'daki indeks
    // aralık dışında kalsa bile)
    const layerRank = (index) => (index === activeIndex ? layerOrder.length : layerOrder.indexOf(index));

    // Yeni fotoğrafı katman sırasının en üstüne taşır
    const showPhoto = useCallback((getNextIndex) => setLayerOrder(prev => {
        const next = getNextIndex(prev[prev.length - 1]);
        return [...prev.filter(i => i !== next), next];
    }), []);
    // Fotoğraf değişince kart her zaman "doldur" (9:16) moduna geçer
    const moveNext = useCallback(() => {
        setShowWhole(false);
        showPhoto(cur => (cur + 1) % total);
    }, [showPhoto, total]);
    const movePrev = useCallback(() => {
        setShowWhole(false);
        showPhoto(cur => (cur - 1 + total) % total);
    }, [showPhoto, total]);

    // Geçiş bitince alttaki katmanları bırak (her yeni geçiş zamanlayıcıyı yeniden başlatır)
    useEffect(() => {
        if (layerOrder.length < 2) return undefined;
        const id = setTimeout(() => setLayerOrder(order => order.slice(-1)), PHOTO_SETTLE_MS);
        return () => clearTimeout(id);
    }, [layerOrder]);

    // Fotoğrafın gerçek oranını ilk yüklendiğinde kaydeder
    const handlePhotoLoad = (url) => (e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (!w || !h) return;
        setPhotoRatios(prev => (prev[url] ? prev : { ...prev, [url]: w / h }));
    };

    const toggleMode = () => setShowWhole(prev => !prev);

    // --- Dokunuş / swipe ---
    const handlePointerDown = (e) => {
        gestureStart.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const handlePointerUp = (e) => {
        const start = gestureStart.current;
        gestureStart.current = null;
        if (!start) return;

        const gesture = resolveGesture(start, { x: e.clientX, y: e.clientY });
        if (gesture === 'tap') {
            const now = Date.now();
            if (now - lastTapAt.current < DOUBLE_TAP_MS) {
                lastTapAt.current = 0;
                return;
            }
            lastTapAt.current = now;
            toggleMode();
        } else if (gesture === 'next' && hasMany) moveNext();
        else if (gesture === 'prev' && hasMany) movePrev();
    };

    const handlePointerCancel = () => { gestureStart.current = null; };

    const handleKeyDown = (e) => {
        if (e.key === 'ArrowRight' && hasMany) moveNext();
        if (e.key === 'ArrowLeft' && hasMany) movePrev();
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleMode();
        }
    };

    if (total === 0) return null;

    // translateZ(0): bazı mobil tarayıcılarda opacity/filter animasyonlu çocuklar border-radius
    // kırpmasının dışına taşmasın diye kart kendi katmanında çizilir.
    return (
        <div className="flex items-center justify-center">
            <div
                className={`relative shrink-0 rounded-xl overflow-hidden bg-slate-200 select-none outline-none ${showWhole ? 'cursor-zoom-in' : 'cursor-zoom-out'}`}
                style={{
                    ...cardBoxStyle(showWhole, photoRatios[images[activeIndex]]),
                    transform: 'translateZ(0)',
                    touchAction: 'none'
                }}
                tabIndex={0}
                onKeyDown={handleKeyDown}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                role="region"
                aria-label={hasMany ? 'Profil fotoğrafları' : 'Profil fotoğrafı'}
            >
                {images.map((url, index) => (
                    <img
                        key={url + index}
                        src={url}
                        alt={hasMany ? `Profil ${index + 1}` : 'Profil fotoğrafı'}
                        aria-hidden={index !== activeIndex}
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-cover"
                        style={photoLayerStyle(layerRank(index))}
                        onLoad={handlePhotoLoad(url)}
                    />
                ))}
            </div>
        </div>
    );
};

ProfileSlider.propTypes = {
    images: PropTypes.arrayOf(PropTypes.string)
};

export default ProfileSlider;
