// changed_fields / pending_fields keys from the server → words for the seller
const FIELD_LABELS = {
    title: 'Title', subtitle: 'Subtitle', image: 'Images', before_img: 'Before image', after_img: 'After image',
    videos: 'Videos', description: 'Description', highlight: 'Highlights', quick_msg: 'Quick messages',
    category: 'Category', sub_category: 'Sub category', variants: 'Variants', attachments: 'Buyer inputs', webview: 'Web view',
};
export const fieldLabel = (key) => FIELD_LABELS[key] || String(key).replace(/_/g, ' ');
