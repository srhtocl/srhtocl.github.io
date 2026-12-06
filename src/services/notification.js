import { getMessagingIfSupported, db } from "./firebase";
import { getToken } from "firebase/messaging";
import { doc, setDoc } from "firebase/firestore";

export const requestForToken = async (userId) => {
    if (!('Notification' in window)) {
        return null;
    }

    try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
            const messaging = await getMessagingIfSupported();
            if (!messaging) return null;
            const token = await getToken(messaging, {
                vapidKey: "BBhWNZ1gSMzdcK2Tr4OhE2wu6m9YtlHVoZ72xsxHFVmDRQEOheC_nXvBKIhPEsW1UHZ2FL9j5GNr57g8VTrgNqw"
            });

            if (token) {
                await saveTokenToDatabase(userId, token);
                return token;
            }
        }
    } catch (_err) {
        // Token alınamadı (izin reddedildi veya tarayıcı desteklemiyor)
    }
    return null;
};

const saveTokenToDatabase = async (userId, token) => {
    if (!userId) return;
    try {
        if (userId === 'admin_device') {
            // Admin token goes to 'admin' collection
            const tokenRef = doc(db, "admin", "notifications");
            await setDoc(tokenRef, { token: token, updatedAt: new Date() }, { merge: true });
        } else {
            // Doküman ID'si artık ziyaretçinin çerez değeriyle (userId) birebir aynı,
            // bu yüzden önce sorguyla ID bulmaya gerek yok. merge:true doküman
            // yoksa oluşturur (fresh kullanıcı), varsa mevcut mesajlara dokunmadan günceller.
            const userChatRef = doc(db, "chats", userId);
            await setDoc(userChatRef, {
                user: userId,
                fcmToken: token,
                tokenUpdatedAt: new Date()
            }, { merge: true });
        }
    } catch (error) {
        console.error("Token kaydetme hatası:", error);
    }
}

export const requestNotificationPermission = async () => {
    if (!('Notification' in window)) {
        return false;
    }
    // Basic request without saving token (legacy/fallback)
    const permission = await Notification.requestPermission();
    return permission === 'granted';
};

export const sendNotification = async (title, body) => {
    if (!('Notification' in window) || Notification.permission !== "granted") return;

    try {
        // Try Service Worker first (Required for Android/PWA)
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.ready;
            if (registration && 'showNotification' in registration) {
                await registration.showNotification(title, {
                    body,
                    icon: "/favicon.ico"
                });
                return;
            }
        }

        // Fallback for Desktop/Standard
        new Notification(title, {
            body,
            icon: "/favicon.ico",
        });

    } catch (error) {
        console.warn("Bildirim hatası (Önemsiz):", error);
    }
};
