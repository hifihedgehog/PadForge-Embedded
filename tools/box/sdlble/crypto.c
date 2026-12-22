/* The key exchange of older Zwift firmware, joystick/ble/SDL_ble_zwift_crypto.h,
   over OpenSSL's libcrypto. The fork's own version stands on Windows' CNG and
   compiles to nothing here. The steps are that file's: a P-256 key pair, ECDH,
   HKDF with SHA-256 salted with the device's key and then the host's, and
   AES-CCM with a 4-byte tag. libcrypto is loaded when a Zwift controller
   connects, as bcrypt.dll is there, and with no libcrypto the driver goes on
   without the older firmware. Its functions are declared here, since the
   image carries the library and no headers. */
#include <dlfcn.h>
#include <stdlib.h>
#include <string.h>

#include "joystick/ble/SDL_ble_zwift_crypto.h"

#define FIELD_SIZE 32                         /* a coordinate, the private scalar, the shared secret */
#define AES_SIZE 32
#define PREFIX_SIZE (SDL_ZWIFT_HKDF_SIZE - AES_SIZE)
#define COUNTER_SIZE 4
#define TAG_SIZE 4
#define MAX_FRAME 512

/* openssl/core.h, params.h and evp.h of OpenSSL 3 */
typedef struct {
    const char *key;
    unsigned int data_type;
    void *data;
    size_t data_size;
    size_t return_size;
} OSSL_PARAM;
#define PARAM_UNSIGNED 2
#define PARAM_UTF8 4
#define PARAM_OCTETS 5
#define PARAM_UNMODIFIED ((size_t)-1)
#define KEY_PUBLIC 0x86
#define KEY_PAIR 0x87
#define CTRL_SET_IVLEN 0x9
#define CTRL_SET_TAG 0x11

static struct {
    void *(*EVP_PKEY_Q_keygen)(void *libctx, const char *properties, const char *type, ...);
    size_t (*EVP_PKEY_get1_encoded_public_key)(void *key, unsigned char **bytes);
    void (*EVP_PKEY_free)(void *key);
    void *(*EVP_PKEY_CTX_new)(void *key, void *engine);
    void *(*EVP_PKEY_CTX_new_from_name)(void *libctx, const char *name, const char *properties);
    void (*EVP_PKEY_CTX_free)(void *context);
    int (*EVP_PKEY_fromdata_init)(void *context);
    int (*EVP_PKEY_fromdata)(void *context, void **key, int selection, OSSL_PARAM *parameters);
    int (*EVP_PKEY_public_check)(void *context);
    int (*EVP_PKEY_derive_init)(void *context);
    int (*EVP_PKEY_derive_set_peer)(void *context, void *peer);
    int (*EVP_PKEY_derive)(void *context, unsigned char *secret, size_t *length);
    const void *(*EVP_sha256)(void);
    unsigned char *(*HMAC)(const void *digest, const void *key, int key_length, const unsigned char *data, size_t length,
                           unsigned char *mac, unsigned int *mac_length);
    const void *(*EVP_aes_256_ccm)(void);
    void *(*EVP_CIPHER_CTX_new)(void);
    void (*EVP_CIPHER_CTX_free)(void *context);
    int (*EVP_CIPHER_CTX_ctrl)(void *context, int type, int argument, void *pointer);
    int (*EVP_DecryptInit_ex)(void *context, const void *cipher, void *engine, const unsigned char *key, const unsigned char *nonce);
    int (*EVP_DecryptUpdate)(void *context, unsigned char *out, int *out_length, const unsigned char *in, int length);
    void (*CRYPTO_free)(void *memory, const char *file, int line);
    void (*OPENSSL_cleanse)(void *memory, size_t length);
} ssl;

struct SDL_ZwiftKeys {
    void *pair;                               /* the host's, NULL before MakeKey or SetKeyPair */
    bool fixed;                               /* SetKeyPair's stands in for the one MakeKey would make */
    uint8_t public_key[SDL_ZWIFT_KEY_SIZE];   /* the pair's public key as sent, X then Y */
    bool session;                             /* the last Derive succeeded */
    uint8_t hkdf[SDL_ZWIFT_HKDF_SIZE];        /* what it gave: the AES key, then the nonce's prefix */
};

static bool load(void)
{
    static const struct {
        const char *name;
        void **to;
    } calls[] = {
#define CALL(name) { #name, (void **)&ssl.name }
        CALL(EVP_PKEY_Q_keygen), CALL(EVP_PKEY_get1_encoded_public_key), CALL(EVP_PKEY_free), CALL(EVP_PKEY_CTX_new),
        CALL(EVP_PKEY_CTX_new_from_name), CALL(EVP_PKEY_CTX_free), CALL(EVP_PKEY_fromdata_init), CALL(EVP_PKEY_fromdata),
        CALL(EVP_PKEY_public_check), CALL(EVP_PKEY_derive_init), CALL(EVP_PKEY_derive_set_peer), CALL(EVP_PKEY_derive),
        CALL(EVP_sha256), CALL(HMAC), CALL(EVP_aes_256_ccm), CALL(EVP_CIPHER_CTX_new), CALL(EVP_CIPHER_CTX_free),
        CALL(EVP_CIPHER_CTX_ctrl), CALL(EVP_DecryptInit_ex), CALL(EVP_DecryptUpdate), CALL(CRYPTO_free), CALL(OPENSSL_cleanse),
#undef CALL
    };
    void *library = dlopen("libcrypto.so.3", RTLD_NOW);
    if (!library)
        return false;
    for (size_t i = 0; i < sizeof(calls) / sizeof(calls[0]); i++) {
        void *call = dlsym(library, calls[i].name);
        if (!call)
            return false;
        __atomic_store_n(calls[i].to, call, __ATOMIC_RELAXED);
    }
    return true;
}

/* A P-256 key from its public half, and its private one when d is not NULL.
   NULL for a point that is not on the curve. */
static void *make_key(const uint8_t *d, const uint8_t *key)
{
    unsigned char point[1 + SDL_ZWIFT_KEY_SIZE] = { 0x04 };   /* uncompressed, SEC 1 2.3.3 */
    unsigned char scalar[FIELD_SIZE];
    char group[] = "P-256";
    OSSL_PARAM parameters[4];
    void *made = NULL, *context, *check;
    int n = 0;

    memcpy(&point[1], key, SDL_ZWIFT_KEY_SIZE);
    parameters[n++] = (OSSL_PARAM){ "group", PARAM_UTF8, group, sizeof(group) - 1, PARAM_UNMODIFIED };
    parameters[n++] = (OSSL_PARAM){ "pub", PARAM_OCTETS, point, sizeof(point), PARAM_UNMODIFIED };
    if (d) {
        /* A number goes in the machine's byte order, least first */
        for (int i = 0; i < FIELD_SIZE; i++)
            scalar[i] = d[FIELD_SIZE - 1 - i];
        parameters[n++] = (OSSL_PARAM){ "priv", PARAM_UNSIGNED, scalar, sizeof(scalar), PARAM_UNMODIFIED };
    }
    parameters[n] = (OSSL_PARAM){ NULL, 0, NULL, 0, 0 };

    context = ssl.EVP_PKEY_CTX_new_from_name(NULL, "EC", NULL);
    if (context && (ssl.EVP_PKEY_fromdata_init(context) != 1 ||
                    ssl.EVP_PKEY_fromdata(context, &made, d ? KEY_PAIR : KEY_PUBLIC, parameters) != 1))
        made = NULL;
    ssl.EVP_PKEY_CTX_free(context);
    ssl.OPENSSL_cleanse(scalar, sizeof(scalar));
    if (!made)
        return NULL;
    check = ssl.EVP_PKEY_CTX_new(made, NULL);
    if (!check || ssl.EVP_PKEY_public_check(check) != 1) {
        ssl.EVP_PKEY_free(made);
        made = NULL;
    }
    ssl.EVP_PKEY_CTX_free(check);
    return made;
}

static void drop_session(SDL_ZwiftKeys *keys)
{
    keys->session = false;
    ssl.OPENSSL_cleanse(keys->hkdf, sizeof(keys->hkdf));
}

static void drop_pair(SDL_ZwiftKeys *keys)
{
    drop_session(keys);
    ssl.EVP_PKEY_free(keys->pair);
    keys->pair = NULL;
    keys->fixed = false;
    ssl.OPENSSL_cleanse(keys->public_key, sizeof(keys->public_key));
}

/* A new pair each time, or SetKeyPair's */
static bool make_pair(void *userdata, uint8_t *public_key)
{
    SDL_ZwiftKeys *keys = userdata;
    drop_session(keys);
    if (!keys->fixed) {
        unsigned char *point = NULL;
        drop_pair(keys);
        keys->pair = ssl.EVP_PKEY_Q_keygen(NULL, NULL, "EC", "P-256");
        if (!keys->pair)
            return false;
        size_t length = ssl.EVP_PKEY_get1_encoded_public_key(keys->pair, &point);
        if (length == 1 + SDL_ZWIFT_KEY_SIZE && point[0] == 0x04)
            memcpy(keys->public_key, &point[1], SDL_ZWIFT_KEY_SIZE);
        else
            length = 0;
        ssl.CRYPTO_free(point, __FILE__, __LINE__);
        if (!length) {
            drop_pair(keys);
            return false;
        }
    }
    memcpy(public_key, keys->public_key, SDL_ZWIFT_KEY_SIZE);
    return true;
}

static bool hmac(const uint8_t *key, size_t key_length, const uint8_t *data, size_t length, uint8_t *mac)
{
    unsigned int size = 0;
    return ssl.HMAC(ssl.EVP_sha256(), key, (int)key_length, data, length, mac, &size) && size == FIELD_SIZE;
}

/* RFC 5869 with empty info, 36 bytes: PRK = HMAC(salt, secret),
   T(1) = HMAC(PRK, 01), T(2) = HMAC(PRK, T(1) | 02) */
static bool expand(const uint8_t *secret, const uint8_t *salt, uint8_t *output)
{
    uint8_t prk[FIELD_SIZE], first[FIELD_SIZE + 1], second[FIELD_SIZE];
    const uint8_t one = 1;
    bool ok = hmac(salt, 2 * SDL_ZWIFT_KEY_SIZE, secret, FIELD_SIZE, prk) && hmac(prk, sizeof(prk), &one, 1, first);
    first[FIELD_SIZE] = 2;
    ok = ok && hmac(prk, sizeof(prk), first, sizeof(first), second);
    if (ok) {
        memcpy(output, first, AES_SIZE);
        memcpy(&output[AES_SIZE], second, PREFIX_SIZE);
    }
    ssl.OPENSSL_cleanse(prk, sizeof(prk));
    ssl.OPENSSL_cleanse(first, sizeof(first));
    ssl.OPENSSL_cleanse(second, sizeof(second));
    return ok;
}

static bool derive(void *userdata, const uint8_t *device_key)
{
    SDL_ZwiftKeys *keys = userdata;
    uint8_t secret[FIELD_SIZE], salt[2 * SDL_ZWIFT_KEY_SIZE];
    size_t length = sizeof(secret);
    void *device, *context;

    drop_session(keys);
    if (!keys->pair || !(device = make_key(NULL, device_key)))
        return false;
    memcpy(salt, device_key, SDL_ZWIFT_KEY_SIZE);
    memcpy(&salt[SDL_ZWIFT_KEY_SIZE], keys->public_key, SDL_ZWIFT_KEY_SIZE);
    context = ssl.EVP_PKEY_CTX_new(keys->pair, NULL);
    keys->session = context && ssl.EVP_PKEY_derive_init(context) == 1 && ssl.EVP_PKEY_derive_set_peer(context, device) == 1 &&
                    ssl.EVP_PKEY_derive(context, secret, &length) == 1 && length == sizeof(secret) &&
                    expand(secret, salt, keys->hkdf);
    ssl.EVP_PKEY_CTX_free(context);
    ssl.EVP_PKEY_free(device);
    ssl.OPENSSL_cleanse(secret, sizeof(secret));
    return keys->session;
}

/* 4 counter bytes, the ciphertext and a 4-byte tag into length - 8 bytes. The
   nonce is the derived prefix and the counter bytes as received. A frame
   whose tag does not match leaves no bytes behind. */
static bool decrypt(void *userdata, const uint8_t *frame, size_t length, uint8_t *plain)
{
    SDL_ZwiftKeys *keys = userdata;
    uint8_t nonce[PREFIX_SIZE + COUNTER_SIZE], tag[TAG_SIZE];
    int count, size = 0;
    void *context;
    bool ok;

    if (!keys->session || length <= SDL_ZWIFT_FRAME_EXTRA || length > MAX_FRAME)
        return false;
    count = (int)(length - SDL_ZWIFT_FRAME_EXTRA);
    memcpy(nonce, &keys->hkdf[AES_SIZE], PREFIX_SIZE);
    memcpy(&nonce[PREFIX_SIZE], frame, COUNTER_SIZE);
    memcpy(tag, &frame[length - TAG_SIZE], TAG_SIZE);
    context = ssl.EVP_CIPHER_CTX_new();
    ok = context && ssl.EVP_DecryptInit_ex(context, ssl.EVP_aes_256_ccm(), NULL, NULL, NULL) == 1 &&
         ssl.EVP_CIPHER_CTX_ctrl(context, CTRL_SET_IVLEN, sizeof(nonce), NULL) == 1 &&
         ssl.EVP_CIPHER_CTX_ctrl(context, CTRL_SET_TAG, sizeof(tag), tag) == 1 &&
         ssl.EVP_DecryptInit_ex(context, NULL, NULL, keys->hkdf, nonce) == 1 &&
         ssl.EVP_DecryptUpdate(context, plain, &size, &frame[COUNTER_SIZE], count) == 1 && size == count;
    ssl.EVP_CIPHER_CTX_free(context);
    if (!ok)
        ssl.OPENSSL_cleanse(plain, (size_t)count);
    return ok;
}

SDL_ZwiftKeys *SDL_ZwiftCrypto_Create(SDL_ZwiftCrypto *crypto)
{
    SDL_ZwiftKeys *keys;
    if (!crypto)
        return NULL;
    memset(crypto, 0, sizeof(*crypto));
    if (!load() || !(keys = calloc(1, sizeof(*keys))))
        return NULL;
    crypto->userdata = keys;
    crypto->MakeKey = make_pair;
    crypto->Derive = derive;
    crypto->Decrypt = decrypt;
    return keys;
}

void SDL_ZwiftCrypto_Destroy(SDL_ZwiftKeys *keys)
{
    if (keys) {
        drop_pair(keys);
        free(keys);
    }
}

bool SDL_ZwiftCrypto_SetKeyPair(SDL_ZwiftKeys *keys, const uint8_t *d, const uint8_t *x, const uint8_t *y)
{
    uint8_t key[SDL_ZWIFT_KEY_SIZE];
    void *pair;
    if (!keys || !d || !x || !y)
        return false;
    memcpy(key, x, FIELD_SIZE);
    memcpy(&key[FIELD_SIZE], y, FIELD_SIZE);
    pair = make_key(d, key);
    if (!pair)
        return false;
    drop_pair(keys);
    keys->pair = pair;
    keys->fixed = true;
    memcpy(keys->public_key, key, sizeof(key));
    return true;
}

bool SDL_ZwiftCrypto_GetDerived(const SDL_ZwiftKeys *keys, uint8_t *hkdf)
{
    if (!keys || !keys->session || !hkdf)
        return false;
    memcpy(hkdf, keys->hkdf, SDL_ZWIFT_HKDF_SIZE);
    return true;
}
