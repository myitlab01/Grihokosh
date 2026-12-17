package com.grihakosh.app.data.firebase

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.PersistentCacheSettings
import com.google.firebase.firestore.Source
import com.google.gson.Gson
import com.google.gson.JsonObject
import kotlinx.coroutines.tasks.await

enum class OperationType(val value: String) {
    CREATE("create"),
    UPDATE("update"),
    DELETE("delete"),
    LIST("list"),
    GET("get"),
    WRITE("write")
}

data class FirebaseAppletConfig(
    val projectId: String = "",
    val appId: String = "",
    val apiKey: String = "",
    val authDomain: String = "",
    val firestoreDatabaseId: String = "",
    val storageBucket: String = "",
    val messagingSenderId: String = "",
    val oAuthClientId: String = ""
)

class FirestoreDiagnosticsException(message: String, cause: Throwable? = null) :
    Exception(message, cause)

object FirebaseConfig {
    private const val TAG = "GrihakoshFirebase"
    private var initialized = false
    private var cachedConfig: FirebaseAppletConfig? = null
    private var cachedDb: FirebaseFirestore? = null
    private var cachedAuth: FirebaseAuth? = null

    fun ensureInitialized(context: Context): FirebaseAppletConfig {
        val config = loadConfig(context)
        if (!initialized) {
            synchronized(this) {
                if (!initialized) {
                    val app = if (FirebaseApp.getApps(context).isNotEmpty()) {
                        FirebaseApp.getInstance()
                    } else if (config.apiKey.isNotEmpty() && config.appId.isNotEmpty() && config.projectId.isNotEmpty()) {
                        val options = FirebaseOptions.Builder()
                            .setApiKey(config.apiKey)
                            .setApplicationId(config.appId)
                            .setProjectId(config.projectId)
                            .apply {
                                if (config.storageBucket.isNotEmpty()) setStorageBucket(config.storageBucket)
                                if (config.messagingSenderId.isNotEmpty()) setGcmSenderId(config.messagingSenderId)
                            }
                            .build()
                        FirebaseApp.initializeApp(context.applicationContext, options)
                    } else {
                        null
                    }

                    if (app != null) {
                        val db = if (config.firestoreDatabaseId.isNotEmpty()) {
                            FirebaseFirestore.getInstance(app, config.firestoreDatabaseId)
                        } else {
                            FirebaseFirestore.getInstance(app)
                        }
                        try {
                            db.firestoreSettings = FirebaseFirestoreSettings.Builder()
                                .setLocalCacheSettings(PersistentCacheSettings.newBuilder().build())
                                .build()
                        } catch (_: Exception) {
                            // Ignore if settings were already applied
                        }
                        cachedDb = db
                        cachedAuth = FirebaseAuth.getInstance(app)
                    }
                    initialized = true
                }
            }
        }
        return config
    }

    fun getFirestore(context: Context): FirebaseFirestore? {
        ensureInitialized(context)
        return cachedDb
    }

    fun getAuth(context: Context): FirebaseAuth? {
        ensureInitialized(context)
        return cachedAuth
    }

    fun getOAuthClientId(context: Context): String =
        ensureInitialized(context).oAuthClientId

    suspend fun testConnection(context: Context) {
        val db = getFirestore(context) ?: return
        try {
            db.collection("test").document("connection").get(Source.SERVER).await()
        } catch (err: Exception) {
            val msg = err.message ?: ""
            if (msg.contains("the client is offline", ignoreCase = true)) {
                Log.e(TAG, "Please check your Firebase configuration.", err)
            }
        }
    }

    fun handleFirestoreError(
        auth: FirebaseAuth?,
        error: Throwable,
        operationType: OperationType,
        path: String?
    ): Nothing {
        val user = auth?.currentUser
        val payload = JsonObject().apply {
            addProperty("error", error.message ?: error.toString())
            addProperty("operationType", operationType.value)
            addProperty("path", path)
            add("authInfo", JsonObject().apply {
                addProperty("userId", user?.uid)
                addProperty("email", user?.email)
                addProperty("emailVerified", user?.isEmailVerified)
                addProperty("isAnonymous", user?.isAnonymous)
                addProperty("tenantId", user?.tenantId)
            })
        }
        val json = payload.toString()
        Log.e(TAG, "Firestore Error: $json", error)
        throw FirestoreDiagnosticsException(json, error)
    }

    private fun loadConfig(context: Context): FirebaseAppletConfig {
        cachedConfig?.let { return it }
        val loaded = try {
            context.assets.open("firebase-applet-config.json").bufferedReader().use { reader ->
                Gson().fromJson(reader, FirebaseAppletConfig::class.java) ?: FirebaseAppletConfig()
            }
        } catch (_: Exception) {
            FirebaseAppletConfig()
        }
        cachedConfig = loaded
        return loaded
    }
}
