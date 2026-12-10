export const swaggerFixArray = (data) => {
    if (data === null || data === undefined) {
        return data;
    }

    if (!data) {
        return [];
    }

    return Array.isArray(data) ? data : data.split(',');
};

export function bytesToSize(bytes) {
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Byte';
    const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)), 10);
    return `${Math.round(bytes / 1024 ** i, 2)} ${sizes[i]}`;
}


