/**
 * @file profile-slider.jsx
 * @description 9:16 dikey kart formatında profil fotoğrafı görünümü (mobil öncelikli).
 *
 * Kullanım:
 *   <ProfileSlider images={["url1", "url2", ...]} />
 *
 * @props
 *   images {string[]} - Fotoğraf URL dizisi
 *
 * @notes
 *   - Ekranda her zaman tek kart görünür; fotoğraflar kartın içinde üst üste durur.
 *   - Kartta swipe (yatay veya dikey; touch + mouse) ve klavye yön tuşlarıyla döngüsel
 *     geçiş: sola / yukarı → sonraki, sağa / aşağı → önceki.
 *   - Geçiş yerinde olur (kayma yok): yeni fotoğraf eskisinin üzerinde bulanıktan
 *     netleşerek belirir; eskisi geçiş bitene kadar altta net kalır.
 *   - Tam ekranda fotoğraflar tek çerçeve kutusunda durur; "tamamını göster" modunda
 *     farklı oranlı fotoğraflar arasında kutu yeni orana animasyonla geçer.
 *   - Karta dokunmak tam ekran görüntüleyiciyi açar ve tarayıcıyı da tam ekrana alır
 *     (Fullscreen API; desteklemeyen tarayıcılarda, ör. iPhone Safari, yalnızca sayfa içi
 *     tam ekran açılır).
 *   - Tam ekranda: yatay swipe fotoğrafı değiştirir; dokunuş veya çift dokunuş "ekranı doldur"
 *     (kırparak) ile "tamamını göster" (gerçek oranında, kırpmadan, çerçeveli) arasında
 *     animasyonlu geçiş yapar
 *     (mobilde "doldur", md+ ekranlarda "tamamı" ile açılır); dikey sürükleme
 *     (parmağı takip eder) veya Esc tam ekrandan çıkar.
 *   - Kart ve tam ekran görüntüleyici dokunma hareketlerini kendisi yönetir
 *     (touch-action: none); sayfa kaydırılmaz.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import HomeBackdrop from './home-backdrop';

// Kart genişliği CSS değişkeni (--pcw) ile verilir; oran 9:16.
// Kart, en yakın size container'ın (home.jsx section, container-type: size) içine her
// kenardan en az 16px boşluk kalacak şekilde sığdırılır:
//   genişlik = min(kap genişliği − 32px, (kap yüksekliği − 32px) × 9/16)
// Ana sayfadaki yükleme iskeleti de aynı değeri kullanır.
export const PROFILE_CARD_WIDTH = 'min(calc(100cqw - 32px), calc((100cqh - 32px) * 9 / 16))';
const PROFILE_CARD_SIZE_STYLE = { '--pcw': PROFILE_CARD_WIDTH };
const CARD_WIDTH = 'var(--pcw)';

// Swipe sayılması için gereken mesafe ve dokunuş sayılacak en fazla hareket (px)
const SWIPE_THRESHOLD = 40;
const TAP_TOLERANCE = 8;

// Tam ekranda dikey sürükleyerek çıkış
const LB_AXIS_LOCK = 6;         // px — hareket ekseni bu kadar hareketten sonra kilitlenir
const LB_CLOSE_DISTANCE = 90;   // px — bu kadar dikey sürüklemede çıkılır
const LB_CLOSE_VELOCITY = 0.55; // px/ms — hızlı bir "flick" de çıkar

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

// Tam ekranda "ekranı doldur" ↔ "tamamını göster" geçişi: fotoğraflar her iki modda da
// ortak çerçeve kutusunu object-fit: cover ile doldurur; "tamamı" modunda kutu etkin
// fotoğrafın kendi oranına (ekrana sığan en büyük boyuta) daralır. Kutu boyutu animasyonla
// değiştiği için kırpılan kenarlar yumuşakça açılır / kapanır; fotoğraf değişince de kutu yeni
// orana aynı animasyonla geçer. Oran bilinmiyorsa (fotoğraf henüz yüklenmediyse) ekranı doldurur.
// Boyutlar yüzde yerine viewport birimleriyle verilir: hesaplanan değer düz px olur ve iki mod
// arasındaki geçiş her tarayıcıda sorunsuz interpolasyonla çalışır.
// "Tamamı" modunda fotoğrafın etrafında LB_WHOLE_FRAME kalınlığında açık renk bir çerçeve
// (box-shadow halkası, yerleşimi etkilemez) olur; çerçevenin dış kenarı ekran kenarlarından
// LB_WHOLE_INSET kadar içeride durur, köşeler LB_WHOLE_RADIUS kadar yuvarlanır. Açık renkli
// arka planda çerçeve seçilsin diye ana sayfa kartındakiyle aynı yumuşak gölge de eklenir.
// Hepsi mod geçişiyle birlikte animasyonlu değişir (iki modda da gölge sayısı aynı tutulur,
// yoksa box-shadow interpolasyonu çalışmaz).
const LB_WHOLE_INSET = 4;   // px — çerçeve ile ekran kenarı arası
const LB_WHOLE_FRAME = 2;   // px
const LB_WHOLE_RADIUS = 10; // px
const LB_FRAME_COLOR = 'rgba(255, 255, 255, 0.85)';
const LB_WHOLE_SHADOW = '0 12px 32px -16px rgba(15, 23, 42, 0.35)';
const LB_NO_SHADOW = '0 0 0 0 rgba(255, 255, 255, 0), 0 0 0 0 rgba(15, 23, 42, 0)';
const LB_FIT_EASING = `700ms ${SMOOTH_EASING}`;
const LB_FIT_TRANSITION = ['width', 'height', 'border-radius', 'box-shadow']
    .map(prop => `${prop} ${LB_FIT_EASING}`)
    .join(', ');

const lbPhotoBoxStyle = (showWhole, ratio) => {
    if (!showWhole || !ratio) {
        return {
            width: '100vw',
            height: '100dvh',
            borderRadius: 0,
            boxShadow: LB_NO_SHADOW
        };
    }
    const edge = (LB_WHOLE_INSET + LB_WHOLE_FRAME) * 2;
    const availW = `(100vw - ${edge}px)`;
    const availH = `(100dvh - ${edge}px)`;
    return {
        width: `min(calc${availW}, calc(${availH} * ${ratio}))`,
        height: `min(calc${availH}, calc(${availW} / ${ratio}))`,
        borderRadius: `${LB_WHOLE_RADIUS}px`,
        boxShadow: `0 0 0 ${LB_WHOLE_FRAME}px ${LB_FRAME_COLOR}, ${LB_WHOLE_SHADOW}`
    };
};

// Bu süre içinde gelen ikinci dokunuş yok sayılır: çift dokunuş da tek dokunuş gibi
// görünümü bir kez değiştirir (iki kez değiştirip başa dönmez).
const DOUBLE_TAP_MS = 300;

// md (≥768px) ekranlarda tam ekran "tamamını göster" moduyla açılır
// (dikey fotoğraf yatay ekrana kırpılmasın diye)
const WIDE_SCREEN_QUERY = '(min-width: 768px)';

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

// --- Tarayıcı tam ekranı (Fullscreen API, webkit önekli yedeğiyle) ---
const getFullscreenElement = () =>
    document.fullscreenElement || document.webkitFullscreenElement || null;

// Kullanıcı hareketinin (dokunuş) işleyicisi içinden çağrılmalıdır.
const enterBrowserFullscreen = () => {
    const el = document.documentElement;
    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!request || getFullscreenElement()) return;
    try {
        request.call(el, { navigationUI: 'hide' })?.catch?.(() => {});
    } catch {
        // Desteklenmiyor — sayfa içi tam ekran görüntüleyici yine de açılır
    }
};

const exitBrowserFullscreen = () => {
    if (!getFullscreenElement()) return;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    try {
        exit?.call(document)?.catch?.(() => {});
    } catch {
        // yok say
    }
};

const ProfileSlider = ({ images = [] }) => {
    // Görünür fotoğraf katmanları, alttan üste; sondaki etkin fotoğraf (bkz. photoLayerStyle)
    const [layerOrder, setLayerOrder] = useState([0]);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const gestureStart = useRef(null); // { x, y } — kart üzerindeki dokunuşun başlangıcı

    // Tam ekran görüntüleyici: görüntüleme modu ve sürükleme durumu
    const [lbShowWhole, setLbShowWhole] = useState(false); // true → fotoğrafın tamamı (kırpmadan)
    const [photoRatios, setPhotoRatios] = useState({});    // url → genişlik / yükseklik
    const [lbDragY, setLbDragY] = useState(0);
    const [lbAxis, setLbAxis] = useState(null); // 'x' | 'y' | null
    const [lbDragging, setLbDragging] = useState(false);
    const lbStart = useRef({ x: 0, y: 0, t: 0 });
    const lbDx = useRef(0);              // yatay hareket ekrana uygulanmaz; yalnızca bırakınca okunur
    const lbDraggingRef = useRef(false); // state güncellemesinin async olmasından etkilenmeyen anlık kontrol
    const closingRef = useRef(false);    // dikey sürüklemeyle çıkış animasyonu sürüyor mu
    const lastLbTapAt = useRef(0);       // son dokunuş zamanı (çift dokunuş algılama)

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
    const moveNext = useCallback(() => showPhoto(cur => (cur + 1) % total), [showPhoto, total]);
    const movePrev = useCallback(() => showPhoto(cur => (cur - 1 + total) % total), [showPhoto, total]);

    // Geçiş bitince alttaki katmanları bırak (her yeni geçiş zamanlayıcıyı yeniden başlatır)
    useEffect(() => {
        if (layerOrder.length < 2) return undefined;
        const id = setTimeout(() => setLayerOrder(order => order.slice(-1)), PHOTO_SETTLE_MS);
        return () => clearTimeout(id);
    }, [layerOrder]);

    // Fotoğrafın gerçek oranını ilk yüklendiğinde kaydeder (kart ve tam ekran aynı URL'leri kullanır)
    const handlePhotoLoad = (url) => (e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (!w || !h) return;
        setPhotoRatios(prev => (prev[url] ? prev : { ...prev, [url]: w / h }));
    };

    const openViewer = () => {
        enterBrowserFullscreen();
        closingRef.current = false;
        // Kartta yapılan çift dokunuşun ikinci dokunuşu görüntüleyiciye düşüp modu değiştirmesin
        lastLbTapAt.current = Date.now();
        setLbShowWhole(window.matchMedia?.(WIDE_SCREEN_QUERY).matches ?? false);
        setLbAxis(null);
        setLbDragY(0);
        setIsFullscreen(true);
    };

    // Tarayıcı tam ekranından çıkış, aşağıdaki efektin temizliğinde yapılır.
    const closeViewer = useCallback(() => setIsFullscreen(false), []);

    // --- Kart: dokunuş / swipe ---
    const handleGestureStart = (e) => {
        gestureStart.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const handleGestureEnd = (e, onTap) => {
        const start = gestureStart.current;
        gestureStart.current = null;
        if (!start) return;

        const gesture = resolveGesture(start, { x: e.clientX, y: e.clientY });
        if (gesture === 'tap') onTap();
        else if (gesture === 'next' && hasMany) moveNext();
        else if (gesture === 'prev' && hasMany) movePrev();
    };

    const handleGestureCancel = () => { gestureStart.current = null; };

    // --- Tam ekran görüntüleyici: yatay swipe → fotoğraf değişir, dokunuş → doldur / tamamı,
    //     dikey sürükleme → çıkış ---
    const handleLbPointerDown = (e) => {
        if (closingRef.current) return; // çıkış animasyonu sürüyor
        lbStart.current = { x: e.clientX, y: e.clientY, t: Date.now() };
        lbDx.current = 0;
        lbDraggingRef.current = true;
        setLbDragging(true);
        setLbAxis(null);
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const handleLbPointerMove = (e) => {
        if (!lbDraggingRef.current) return;
        const dx = e.clientX - lbStart.current.x;
        const dy = e.clientY - lbStart.current.y;

        let axis = lbAxis;
        if (!axis) {
            if (Math.abs(dx) < LB_AXIS_LOCK && Math.abs(dy) < LB_AXIS_LOCK) return;
            axis = (Math.abs(dx) > Math.abs(dy) && hasMany) ? 'x' : 'y';
            setLbAxis(axis);
        }

        if (axis === 'x') lbDx.current = dx;
        else setLbDragY(dy);
    };

    const handleLbPointerUp = () => {
        if (!lbDraggingRef.current) return;
        lbDraggingRef.current = false;
        setLbDragging(false);

        // Neredeyse hiç hareket yoksa dokunuş → "ekranı doldur" / "tamamını göster" arasında geçiş.
        // Çift dokunuşun ikinci dokunuşu yok sayılır (tek ve çift dokunuş aynı sonucu verir).
        if (!lbAxis) {
            const now = Date.now();
            if (now - lastLbTapAt.current < DOUBLE_TAP_MS) {
                lastLbTapAt.current = 0;
                return;
            }
            lastLbTapAt.current = now;
            setLbShowWhole(prev => !prev);
            return;
        }

        if (lbAxis === 'y') {
            const elapsed = Math.max(Date.now() - lbStart.current.t, 1);
            const velocity = Math.abs(lbDragY) / elapsed;
            if (Math.abs(lbDragY) > LB_CLOSE_DISTANCE || velocity > LB_CLOSE_VELOCITY) {
                // Fotoğrafı sürükleme yönünde ekran dışına götür; bitince çık (onTransitionEnd)
                closingRef.current = true;
                setLbDragY((lbDragY >= 0 ? 1 : -1) * (window.innerHeight || 800));
            } else {
                setLbAxis(null);
                setLbDragY(0);
            }
            return;
        }

        const dx = lbDx.current;
        if (dx < -SWIPE_THRESHOLD) moveNext();
        else if (dx > SWIPE_THRESHOLD) movePrev();
        setLbAxis(null);
    };

    const handleLbPointerCancel = () => {
        if (!lbDraggingRef.current) return;
        lbDraggingRef.current = false;
        setLbDragging(false);
        if (closingRef.current) return;
        setLbAxis(null);
        setLbDragY(0);
    };

    // Çıkış animasyonu (transform) fiilen bittiğinde görüntüleyiciyi kapatır.
    // Fotoğrafların opacity/filter geçişleri de buraya kabarır; hedef ve özellik ile ayıklanır.
    const handleLbTransitionEnd = (e) => {
        if (e.target !== e.currentTarget || e.propertyName !== 'transform' || !closingRef.current) return;
        closingRef.current = false;
        closeViewer();
    };

    const handleKeyDown = (e) => {
        if (isFullscreen) return; // tam ekranda yön tuşlarını window dinleyicisi yönetir
        if (e.key === 'ArrowRight') moveNext();
        if (e.key === 'ArrowLeft')  movePrev();
    };

    // Tam ekrandayken: klavye kısayolları ve tarayıcı tam ekranıyla eşitleme.
    // Kullanıcı tarayıcı tam ekranından kendisi çıkarsa (Esc, geri hareketi) görüntüleyici de kapanır.
    // Görüntüleyici kapanınca ya da bileşen kaldırılınca tarayıcı tam ekranından çıkılır.
    useEffect(() => {
        if (!isFullscreen) return undefined;

        const handleKey = (e) => {
            if (e.key === 'Escape') closeViewer();
            if (e.key === 'ArrowRight') moveNext();
            if (e.key === 'ArrowLeft') movePrev();
        };
        const handleFullscreenChange = () => {
            if (!getFullscreenElement()) closeViewer();
        };

        window.addEventListener('keydown', handleKey);
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
        return () => {
            window.removeEventListener('keydown', handleKey);
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
            exitBrowserFullscreen();
        };
    }, [isFullscreen, closeViewer, moveNext, movePrev]);

    if (total === 0) return null;

    const renderLightbox = () => {
        if (!isFullscreen) return null;

        // Dikey sürüklerken fotoğraf parmağı birebir takip eder (geçiş kapalı);
        // bırakınca (yerine oturma / çıkış) CSS transition devreye girer.
        const dyApplied = lbAxis === 'y' ? lbDragY : 0;
        const backdropOpacity = lbAxis === 'y'
            ? Math.max(1 - Math.abs(lbDragY) / 400, 0)
            : 1;

        // body'ye portal: üst elemanlardaki containment (ana sayfa section'ı size container)
        // fixed konumlandırmayı o elemana hapsetmesin, görüntüleyici tüm ekranı kaplasın.
        // Arka plan ana sayfanınkiyle aynı (HomeBackdrop); dikey sürüklerken saydamlaşır.
        // Tüm fotoğraflar tek bir çerçeve kutusunun içinde üst üste durur; kutunun boyutu etkin
        // fotoğrafın oranına göre belirlenir, fotoğraf değişince yeni orana animasyonla geçer.
        return createPortal(
            <div
                className="fixed inset-0 z-[100] overflow-hidden overscroll-none"
                style={{ touchAction: 'none' }}
                onPointerDown={handleLbPointerDown}
                onPointerMove={handleLbPointerMove}
                onPointerUp={handleLbPointerUp}
                onPointerCancel={handleLbPointerCancel}
            >
                <HomeBackdrop
                    className="absolute inset-0"
                    style={{
                        opacity: backdropOpacity,
                        transition: lbDragging ? 'none' : 'opacity 220ms ease-out'
                    }}
                />
                <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                        transform: `translate3d(0, ${dyApplied}px, 0)`,
                        transition: lbDragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
                    }}
                    onTransitionEnd={handleLbTransitionEnd}
                >
                    {/* translateZ(0): bazı mobil tarayıcılarda opacity/filter animasyonlu çocuklar
                        border-radius kırpmasının dışına taşmasın diye kutu kendi katmanında çizilir */}
                    <div
                        className="relative shrink-0 overflow-hidden isolate"
                        style={{
                            ...lbPhotoBoxStyle(lbShowWhole, photoRatios[images[activeIndex]]),
                            transform: 'translateZ(0)',
                            transition: LB_FIT_TRANSITION
                        }}
                    >
                        {images.map((url, index) => (
                            <img
                                key={url + index}
                                src={url}
                                alt={`Profil ${index + 1}`}
                                aria-hidden={index !== activeIndex}
                                className="absolute inset-0 block w-full h-full object-cover select-none"
                                style={photoLayerStyle(layerRank(index))}
                                onLoad={handlePhotoLoad(url)}
                                draggable={false}
                            />
                        ))}
                    </div>
                </div>
            </div>,
            document.body
        );
    };

    // Lightbox kartın kardeşi olarak render edilir; içindeki pointer olayları
    // React ağacında kartın swipe/dokunuş işleyicilerine kabarmaz.
    return (
        <>
            <div className="flex items-center justify-center" style={PROFILE_CARD_SIZE_STYLE}>
                <div
                    className="relative aspect-[9/16] rounded-xl overflow-hidden bg-slate-200 cursor-pointer select-none outline-none shadow-[0_12px_32px_-16px_rgba(15,23,42,0.35)]"
                    style={{ width: CARD_WIDTH, touchAction: 'none' }}
                    tabIndex={hasMany ? 0 : undefined}
                    onKeyDown={hasMany ? handleKeyDown : undefined}
                    onPointerDown={handleGestureStart}
                    onPointerUp={(e) => handleGestureEnd(e, openViewer)}
                    onPointerCancel={handleGestureCancel}
                    role={hasMany ? 'region' : undefined}
                    aria-label={hasMany ? 'Profil fotoğrafları' : undefined}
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
            {renderLightbox()}
        </>
    );
};

ProfileSlider.propTypes = {
    images: PropTypes.arrayOf(PropTypes.string)
};

export default ProfileSlider;
