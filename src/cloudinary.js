// Upload anh len Cloudinary qua REST API (signed upload).
// Dung axios (da co san) + crypto de ky, khong can them SDK.
// Cloudinary fetch truc tiep tu URL anh (vd link dinh kem Discord), nen
// khong can tai byte anh ve may.

const crypto = require('crypto');
const axios = require('axios');
const config = require('./config');

function isConfigured() {
  return Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret);
}

/**
 * Ky chu ky cho cac tham so (tru file/api_key/resource_type/cloud_name).
 * Quy tac Cloudinary: sap xep key theo alphabet, noi "k=v" bang "&", noi them
 * api_secret roi sha1.
 */
function sign(params) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + config.cloudinaryApiSecret).digest('hex');
}

/**
 * Upload 1 anh tu URL (vd link dinh kem Discord) len Cloudinary.
 * @param {string} imageUrl
 * @returns {Promise<string>} secure_url cua anh tren Cloudinary.
 */
async function uploadFromUrl(imageUrl) {
  if (!isConfigured()) {
    throw new Error('Chua cau hinh Cloudinary (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET).');
  }

  // Cloudinary doi timestamp tinh bang GIAY
  const timestamp = Math.floor(Date.now() / 1000);
  const signParams = { timestamp };
  if (config.cloudinaryFolder) signParams.folder = config.cloudinaryFolder;

  const form = new URLSearchParams();
  form.append('file', imageUrl);
  form.append('api_key', config.cloudinaryApiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', sign(signParams));
  if (config.cloudinaryFolder) form.append('folder', config.cloudinaryFolder);

  const url = `https://api.cloudinary.com/v1_1/${config.cloudinaryCloudName}/image/upload`;
  const res = await axios.post(url, form, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 60000,
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });
  return res.data.secure_url;
}

/**
 * Upload nhieu anh tuan tu (giu nguyen thu tu). Loi 1 anh -> nem loi.
 * @param {string[]} imageUrls
 * @returns {Promise<string[]>}
 */
async function uploadManyFromUrls(imageUrls) {
  const out = [];
  for (const u of imageUrls) {
    out.push(await uploadFromUrl(u));
  }
  return out;
}

module.exports = { isConfigured, uploadFromUrl, uploadManyFromUrls };
