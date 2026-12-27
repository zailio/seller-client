export default {
    filters: {
        myp: {
            "newest": "Newest",
            "low-to-high": "Low to High",
            "high-to-low": "High to Low",
            "oldest": "Oldest"
        }
    },
    date_option: {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
    },
    time_option: {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    },
    time_and_date: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true // or false for 24-hour time
    },
    google_client_id: '1056886157027-1rtdbomgd8nsjk96p9rsl447ibo3mmpu.apps.googleusercontent.com',
    WS_URL: 'wss://api.aajteq.com/ws',
    SERVER_URL: 'https://api.aajteq.com',
    NEXT_PUBLIC_SITE_URL: 'https://api.aajteq.com',
    NEXT_SERVER_URL: 'https://api.aajteq.com',
    client_url: process.env.NEXT_PUBLIC_CLIENT_URL || 'https://aajteq.com',
    demo: process.env.NEXT_PUBLIC_DEMO === '1',
    // WhatsApp abandoned-cart reminders: enable only once chat_aajteq supports cart.abandoned
    abandoned_whatsapp: process.env.NEXT_PUBLIC_ABANDONED_WHATSAPP === '1',
    android_link: 'https://play.google.com/store/apps/details?id=com.inrloverinfra.zailio',
    domain: process.env.NEXT_PUBLIC_COOKIE_DOMAIN || 'aajteq.com'
};
