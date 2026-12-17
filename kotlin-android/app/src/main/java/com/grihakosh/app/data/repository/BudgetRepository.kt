package com.grihakosh.app.data.repository

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Source
import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.grihakosh.app.data.firebase.FirebaseConfig
import com.grihakosh.app.data.firebase.OperationType
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.AccountTypeIconKey
import com.grihakosh.app.data.model.AccountTypeItem
import com.grihakosh.app.data.model.BackupWorkspacePayload
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.CategoryLimits
import com.grihakosh.app.data.model.CurrencyCode
import com.grihakosh.app.data.model.DefaultAccountType
import com.grihakosh.app.data.model.Deposit
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.ExpenseInput
import com.grihakosh.app.data.model.FamilyBudgetBackupPayload
import com.grihakosh.app.data.model.MonthlyBudget
import com.grihakosh.app.data.model.UserWorkspace
import com.grihakosh.app.data.model.ValidationLimits
import com.grihakosh.app.data.util.Formatters
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import java.text.Collator
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class LocalGuestStoreData(
    val workspace: UserWorkspace? = null,
    val accounts: List<Account> = emptyList(),
    val budgets: List<MonthlyBudget> = emptyList(),
    val budgetItems: List<BudgetItem> = emptyList(),
    val expenses: List<Expense> = emptyList(),
    val deposits: List<Deposit> = emptyList()
)

data class RestoreResult(
    val importedExpenses: Int,
    val importedDeposits: Int,
    val importedBudgets: Int
)

class BudgetRepository(context: Context) {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val gson = Gson()
    private val prettyGson: Gson = GsonBuilder().setPrettyPrinting().create()
    private val localStoreFlow = MutableStateFlow(readLocalStore())

    private val db: FirebaseFirestore?
        get() = FirebaseConfig.getFirestore(appContext)

    private val auth
        get() = FirebaseConfig.getAuth(appContext)

    fun isOnline(): Boolean {
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun readLocalStore(): LocalGuestStoreData {
        val raw = prefs.getString(LOCAL_GUEST_STORAGE_KEY, null) ?: return LocalGuestStoreData()
        return try {
            val parsed = gson.fromJson(raw, LocalGuestStoreData::class.java)
            LocalGuestStoreData(
                workspace = parsed?.workspace,
                accounts = parsed?.accounts.orEmpty(),
                budgets = parsed?.budgets.orEmpty(),
                budgetItems = parsed?.budgetItems.orEmpty(),
                expenses = parsed?.expenses.orEmpty(),
                deposits = parsed?.deposits.orEmpty()
            )
        } catch (_: Exception) {
            LocalGuestStoreData()
        }
    }

    private fun writeLocalStore(next: LocalGuestStoreData) {
        localStoreFlow.value = next
        prefs.edit().putString(LOCAL_GUEST_STORAGE_KEY, gson.toJson(next)).apply()
    }

    private fun nowIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date())
    }

    private fun generateLocalId(prefix: String): String =
        "${prefix}_${UUID.randomUUID().toString().replace("-", "").take(16)}"

    private fun compareBn(a: String, b: String): Int {
        val collator = Collator.getInstance(Locale("bn", "BD"))
        return collator.compare(a, b)
    }

    private suspend fun getDocCacheFirst(ref: DocumentReference): DocumentSnapshot? {
        return try {
            ref.get(Source.CACHE).await()
        } catch (_: Exception) {
            if (!isOnline()) return null
            try {
                ref.get(Source.DEFAULT).await()
            } catch (err: Exception) {
                if (isOfflineError(err)) null else throw err
            }
        }
    }

    private fun isOfflineError(err: Throwable): Boolean {
        if (err is FirebaseFirestoreException) {
            if (
                err.code == FirebaseFirestoreException.Code.UNAVAILABLE ||
                err.code == FirebaseFirestoreException.Code.FAILED_PRECONDITION
            ) {
                return true
            }
        }
        val msg = err.message?.lowercase(Locale.US).orEmpty()
        return msg.contains("offline") || msg.contains("failed to get document")
    }

    private suspend fun commitWrite(
        block: suspend () -> Unit,
        operationType: OperationType,
        path: String
    ) {
        val timeoutMs = if (isOnline()) ONLINE_WRITE_ACK_TIMEOUT_MS else OFFLINE_LOCAL_COMMIT_GRACE_MS
        try {
            withTimeoutOrNull(timeoutMs) {
                block()
            }
        } catch (err: TimeoutCancellationException) {
            // Ignored: local offline persistence handles eventual sync
        } catch (err: Exception) {
            FirebaseConfig.handleFirestoreError(auth, err, operationType, path)
        }
    }

    private fun DocumentSnapshot.getIsoOrNull(field: String): String? {
        val v = get(field)
        return when (v) {
            is Timestamp -> {
                val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                sdf.timeZone = TimeZone.getTimeZone("UTC")
                sdf.format(v.toDate())
            }
            is String -> v
            else -> null
        }
    }

    // ─────────────────────────── Subscriptions ───────────────────────────

    fun observeWorkspace(uid: String, onPending: (Boolean) -> Unit): Flow<UserWorkspace?> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { it.workspace }
        }
        val firestore = db ?: return localStoreFlow.map { it.workspace }
        val path = "users/$uid"
        return callbackFlow {
            val reg: ListenerRegistration = firestore.collection("users").document(uid)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.GET, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    if (snap != null && snap.exists()) {
                        trySend(
                            UserWorkspace(
                                ownerId = snap.getString("ownerId") ?: uid,
                                familyName = snap.getString("familyName") ?: "আমার পরিবার",
                                currency = snap.getString("currency") ?: "BDT",
                                seeded = snap.getBoolean("seeded") ?: false,
                                createdAt = snap.getIsoOrNull("createdAt"),
                                updatedAt = snap.getIsoOrNull("updatedAt")
                            )
                        )
                    } else {
                        trySend(null)
                    }
                }
            awaitClose { reg.remove() }
        }
    }

    fun observeAccounts(uid: String, onPending: (Boolean) -> Unit): Flow<List<Account>> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { store ->
                store.accounts.sortedWith { a, b -> compareBn(a.name, b.name) }
            }
        }
        val firestore = db ?: return localStoreFlow.map { it.accounts }
        val path = "users/$uid/accounts"
        return callbackFlow {
            val reg = firestore.collection("users").document(uid).collection("accounts")
                .whereEqualTo("ownerId", uid)
                .limit(50)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.LIST, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    val list = snap?.documents.orEmpty().map { d ->
                        Account(
                            id = d.id,
                            ownerId = d.getString("ownerId") ?: uid,
                            name = d.getString("name") ?: "",
                            accountType = d.getString("accountType") ?: "cash",
                            balance = d.getDouble("balance") ?: 0.0,
                            initialBalance = d.getDouble("initialBalance") ?: 0.0,
                            createdAt = d.getIsoOrNull("createdAt"),
                            updatedAt = d.getIsoOrNull("updatedAt")
                        )
                    }.sortedWith { a, b -> compareBn(a.name, b.name) }
                    trySend(list)
                }
            awaitClose { reg.remove() }
        }
    }

    fun observeBudgets(uid: String, onPending: (Boolean) -> Unit): Flow<List<MonthlyBudget>> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { store ->
                store.budgets.sortedByDescending { it.monthKey }
            }
        }
        val firestore = db ?: return localStoreFlow.map { it.budgets }
        val path = "users/$uid/budgets"
        return callbackFlow {
            val reg = firestore.collection("users").document(uid).collection("budgets")
                .whereEqualTo("ownerId", uid)
                .limit(60)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.LIST, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    val list = snap?.documents.orEmpty().map { d ->
                        @Suppress("UNCHECKED_CAST")
                        val rawMap = d.get("categoryLimits") as? Map<String, Any?>
                        MonthlyBudget(
                            id = d.id,
                            ownerId = d.getString("ownerId") ?: uid,
                            monthKey = d.getString("monthKey") ?: d.id,
                            totalLimit = d.getDouble("totalLimit") ?: 0.0,
                            categoryLimits = CategoryLimits.fromMap(rawMap),
                            notes = d.getString("notes") ?: "",
                            createdAt = d.getIsoOrNull("createdAt"),
                            updatedAt = d.getIsoOrNull("updatedAt")
                        )
                    }.sortedByDescending { it.monthKey }
                    trySend(list)
                }
            awaitClose { reg.remove() }
        }
    }

    fun observeBudgetItems(uid: String, onPending: (Boolean) -> Unit): Flow<List<BudgetItem>> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { it.budgetItems }
        }
        val firestore = db ?: return localStoreFlow.map { it.budgetItems }
        val path = "users/$uid/budgetItems"
        return callbackFlow {
            val reg = firestore.collection("users").document(uid).collection("budgetItems")
                .whereEqualTo("ownerId", uid)
                .limit(500)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.LIST, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    val list = snap?.documents.orEmpty().map { d ->
                        BudgetItem(
                            id = d.id,
                            ownerId = d.getString("ownerId") ?: uid,
                            monthKey = d.getString("monthKey") ?: "",
                            categoryKey = d.getString("categoryKey") ?: "",
                            nodeId = d.getString("nodeId") ?: "",
                            parentId = d.getString("parentId") ?: "",
                            level = (d.getLong("level") ?: 1L).toInt().coerceIn(1, 3),
                            name = d.getString("name") ?: "",
                            limit = d.getDouble("limit") ?: 0.0,
                            hidden = d.getBoolean("hidden") ?: false,
                            createdAt = d.getIsoOrNull("createdAt"),
                            updatedAt = d.getIsoOrNull("updatedAt")
                        )
                    }
                    trySend(list)
                }
            awaitClose { reg.remove() }
        }
    }

    fun observeExpenses(uid: String, onPending: (Boolean) -> Unit): Flow<List<Expense>> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { store ->
                store.expenses.sortedByDescending { it.date }
            }
        }
        val firestore = db ?: return localStoreFlow.map { it.expenses }
        val path = "users/$uid/expenses"
        return callbackFlow {
            val reg = firestore.collection("users").document(uid).collection("expenses")
                .whereEqualTo("ownerId", uid)
                .limit(5000)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.LIST, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    val list = snap?.documents.orEmpty().map { d ->
                        Expense(
                            id = d.id,
                            ownerId = d.getString("ownerId") ?: uid,
                            accountId = d.getString("accountId") ?: "",
                            accountName = d.getString("accountName") ?: "",
                            category = d.getString("category") ?: "others",
                            categoryName = d.getString("categoryName"),
                            subCategoryId = d.getString("subCategoryId"),
                            subCategoryName = d.getString("subCategoryName"),
                            subSubCategoryId = d.getString("subSubCategoryId"),
                            subSubCategoryName = d.getString("subSubCategoryName"),
                            amount = d.getDouble("amount") ?: 0.0,
                            date = d.getString("date") ?: "",
                            monthKey = d.getString("monthKey") ?: "",
                            title = d.getString("title") ?: "",
                            location = d.getString("location") ?: "",
                            member = d.getString("member") ?: "পরিবার (যৌথ)",
                            createdAt = d.getIsoOrNull("createdAt"),
                            updatedAt = d.getIsoOrNull("updatedAt")
                        )
                    }.sortedByDescending { it.date }
                    trySend(list)
                }
            awaitClose { reg.remove() }
        }
    }

    fun observeDeposits(uid: String, onPending: (Boolean) -> Unit): Flow<List<Deposit>> {
        if (isLocalGuest(uid)) {
            onPending(false)
            return localStoreFlow.map { store ->
                store.deposits.sortedByDescending { it.date }
            }
        }
        val firestore = db ?: return localStoreFlow.map { it.deposits }
        val path = "users/$uid/deposits"
        return callbackFlow {
            val reg = firestore.collection("users").document(uid).collection("deposits")
                .whereEqualTo("ownerId", uid)
                .limit(250)
                .addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
                    if (err != null) {
                        try {
                            FirebaseConfig.handleFirestoreError(auth, err, OperationType.LIST, path)
                        } catch (e: Exception) {
                            close(e)
                        }
                        return@addSnapshotListener
                    }
                    onPending(snap?.metadata?.hasPendingWrites() == true)
                    val list = snap?.documents.orEmpty().map { d ->
                        Deposit(
                            id = d.id,
                            ownerId = d.getString("ownerId") ?: uid,
                            accountId = d.getString("accountId") ?: "",
                            accountName = d.getString("accountName") ?: "",
                            amount = d.getDouble("amount") ?: 0.0,
                            source = d.getString("source") ?: "",
                            date = d.getString("date") ?: "",
                            monthKey = d.getString("monthKey") ?: "",
                            createdAt = d.getIsoOrNull("createdAt")
                        )
                    }.sortedByDescending { it.date }
                    trySend(list)
                }
            awaitClose { reg.remove() }
        }
    }

    // ─────────────────────────── Mutations ───────────────────────────

    suspend fun ensureWorkspace(uid: String, displayName: String? = null): UserWorkspace {
        val defaultName = if (!displayName.isNullOrBlank()) {
            "${Formatters.clampString(displayName, 40)} পরিবার"
        } else {
            "আমার পরিবার"
        }

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            store.workspace?.let { return it }
            val now = nowIso()
            val ws = UserWorkspace(
                ownerId = uid,
                familyName = Formatters.clampString(defaultName, ValidationLimits.MAX_FAMILY_NAME_LENGTH),
                currency = "BDT",
                seeded = false,
                createdAt = now,
                updatedAt = now
            )
            writeLocalStore(store.copy(workspace = ws))
            return ws
        }

        val firestore = db ?: return UserWorkspace(ownerId = uid, familyName = defaultName)
        val path = "users/$uid"
        val ref = firestore.collection("users").document(uid)
        val cleanFamily = Formatters.clampString(defaultName, ValidationLimits.MAX_FAMILY_NAME_LENGTH)
        val fallback = UserWorkspace(ownerId = uid, familyName = cleanFamily, currency = "BDT", seeded = false)

        return try {
            val snap = getDocCacheFirst(ref)
            if (snap != null && snap.exists()) {
                UserWorkspace(
                    ownerId = snap.getString("ownerId") ?: uid,
                    familyName = snap.getString("familyName") ?: cleanFamily,
                    currency = snap.getString("currency") ?: "BDT",
                    seeded = snap.getBoolean("seeded") ?: false,
                    createdAt = snap.getIsoOrNull("createdAt"),
                    updatedAt = snap.getIsoOrNull("updatedAt")
                )
            } else if (!isOnline()) {
                fallback
            } else {
                val payload = mapOf(
                    "ownerId" to uid,
                    "familyName" to cleanFamily,
                    "currency" to "BDT",
                    "seeded" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                commitWrite({ ref.set(payload).await() }, OperationType.WRITE, path)
                fallback
            }
        } catch (err: Exception) {
            if (isOfflineError(err) || !isOnline()) fallback
            else FirebaseConfig.handleFirestoreError(auth, err, OperationType.WRITE, path)
        }
    }

    suspend fun updateWorkspaceProfile(uid: String, familyName: String, currency: CurrencyCode) {
        val cleanName = Formatters.clampString(
            familyName.ifBlank { "আমার পরিবার" },
            ValidationLimits.MAX_FAMILY_NAME_LENGTH
        )
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val nextWs = UserWorkspace(
                ownerId = uid,
                familyName = cleanName,
                currency = currency.code,
                seeded = store.workspace?.seeded ?: false,
                createdAt = store.workspace?.createdAt ?: now,
                updatedAt = now
            )
            writeLocalStore(store.copy(workspace = nextWs))
            return
        }
        val firestore = db ?: return
        val path = "users/$uid"
        commitWrite(
            {
                firestore.collection("users").document(uid).update(
                    mapOf(
                        "familyName" to cleanName,
                        "currency" to currency.code,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            },
            OperationType.UPDATE,
            path
        )
    }

    suspend fun addAccountType(uid: String, name: String, iconKey: AccountTypeIconKey): String {
        val rand = UUID.randomUUID().toString().replace("-", "").take(6)
        val ts = (System.currentTimeMillis() % 100000L).toString(36)
        val typeKey = "type_${ts}$rand"
        val itemId = "${Formatters.ACCOUNT_TYPES_SENTINEL_MONTH}_$typeKey"
        val cleanName = Formatters.clampString(name, ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH)
            .ifEmpty { "কাস্টম ধরন" }

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val newItem = BudgetItem(
                id = itemId,
                ownerId = uid,
                monthKey = Formatters.ACCOUNT_TYPES_SENTINEL_MONTH,
                categoryKey = Formatters.ACCOUNT_TYPES_CATEGORY_KEY,
                nodeId = typeKey,
                parentId = iconKey.key,
                level = 1,
                name = cleanName,
                limit = 0.0,
                hidden = false,
                createdAt = now,
                updatedAt = now
            )
            writeLocalStore(
                store.copy(budgetItems = store.budgetItems.filter { it.id != itemId } + newItem)
            )
            return typeKey
        }

        val firestore = db ?: return typeKey
        val path = "users/$uid/budgetItems/$itemId"
        commitWrite(
            {
                firestore.collection("users").document(uid).collection("budgetItems")
                    .document(itemId)
                    .set(
                        mapOf(
                            "ownerId" to uid,
                            "monthKey" to Formatters.ACCOUNT_TYPES_SENTINEL_MONTH,
                            "categoryKey" to Formatters.ACCOUNT_TYPES_CATEGORY_KEY,
                            "nodeId" to typeKey,
                            "parentId" to iconKey.key,
                            "level" to 1,
                            "name" to cleanName,
                            "limit" to 0.0,
                            "hidden" to false,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
            },
            OperationType.CREATE,
            path
        )
        return typeKey
    }

    suspend fun deleteOrHideAccountType(
        uid: String,
        typeKey: String,
        name: String,
        iconKey: AccountTypeIconKey,
        isCustom: Boolean,
        savedItemId: String?
    ) {
        val docId = savedItemId ?: "${Formatters.ACCOUNT_TYPES_SENTINEL_MONTH}_$typeKey"
        val cleanName = Formatters.clampString(name, ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH)
            .ifEmpty { typeKey }

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            if (isCustom) {
                writeLocalStore(store.copy(budgetItems = store.budgetItems.filter { it.id != docId }))
                return
            }
            val now = nowIso()
            val existing = store.budgetItems.firstOrNull { it.id == docId }
            val updated = existing?.copy(name = cleanName, limit = 0.0, hidden = true, updatedAt = now)
                ?: BudgetItem(
                    id = docId,
                    ownerId = uid,
                    monthKey = Formatters.ACCOUNT_TYPES_SENTINEL_MONTH,
                    categoryKey = Formatters.ACCOUNT_TYPES_CATEGORY_KEY,
                    nodeId = typeKey,
                    parentId = iconKey.key,
                    level = 1,
                    name = cleanName,
                    limit = 0.0,
                    hidden = true,
                    createdAt = now,
                    updatedAt = now
                )
            writeLocalStore(
                store.copy(budgetItems = store.budgetItems.filter { it.id != docId } + updated)
            )
            return
        }

        val firestore = db ?: return
        val path = "users/$uid/budgetItems/$docId"
        val ref = firestore.collection("users").document(uid).collection("budgetItems").document(docId)
        if (isCustom) {
            commitWrite({ ref.delete().await() }, OperationType.DELETE, path)
            return
        }
        val snap = try {
            getDocCacheFirst(ref)
        } catch (err: Exception) {
            FirebaseConfig.handleFirestoreError(auth, err, OperationType.WRITE, path)
        }
        if (snap?.exists() == true || savedItemId != null) {
            commitWrite(
                {
                    ref.update(
                        mapOf(
                            "name" to cleanName,
                            "limit" to 0.0,
                            "hidden" to true,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.UPDATE,
                path
            )
        } else {
            commitWrite(
                {
                    ref.set(
                        mapOf(
                            "ownerId" to uid,
                            "monthKey" to Formatters.ACCOUNT_TYPES_SENTINEL_MONTH,
                            "categoryKey" to Formatters.ACCOUNT_TYPES_CATEGORY_KEY,
                            "nodeId" to typeKey,
                            "parentId" to iconKey.key,
                            "level" to 1,
                            "name" to cleanName,
                            "limit" to 0.0,
                            "hidden" to true,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.CREATE,
                path
            )
        }
    }

    suspend fun restoreDefaultAccountTypes(uid: String, accountTypes: List<AccountTypeItem>) {
        val defaultKeys = Formatters.DEFAULT_ACCOUNT_TYPES.map { it.key }.toSet()
        val hiddenDefaults = accountTypes.filter {
            it.hidden && defaultKeys.contains(it.typeKey.ifEmpty { it.id })
        }
        if (hiddenDefaults.isEmpty()) return

        if (isLocalGuest(uid)) {
            val removeIds = hiddenDefaults.map { it.id }.toSet()
            val store = readLocalStore()
            writeLocalStore(store.copy(budgetItems = store.budgetItems.filter { !removeIds.contains(it.id) }))
            return
        }

        val firestore = db ?: return
        val batch = firestore.batch()
        for (item in hiddenDefaults) {
            batch.delete(firestore.collection("users").document(uid).collection("budgetItems").document(item.id))
        }
        commitWrite({ batch.commit().await() }, OperationType.DELETE, "users/$uid/budgetItems")
    }

    private fun applyLocalAccountTypeBinding(
        uid: String,
        items: List<BudgetItem>,
        accountId: String,
        customBinding: Formatters.AccountTypeBinding?
    ): List<BudgetItem> {
        val bindingId = "${Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_$accountId"
        val rest = items.filter { it.id != bindingId }
        if (customBinding == null) return rest
        val existing = items.firstOrNull { it.id == bindingId }
        val cleanName = Formatters.clampString(customBinding.name, ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH)
            .ifEmpty { "কাস্টম ধরন" }
        val now = nowIso()
        val bindingItem = BudgetItem(
            id = bindingId,
            ownerId = uid,
            monthKey = Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
            categoryKey = Formatters.ACCOUNT_TYPE_MAP_CATEGORY_KEY,
            nodeId = accountId,
            parentId = customBinding.typeKey,
            level = 1,
            name = cleanName,
            limit = 0.0,
            hidden = false,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now
        )
        return rest + bindingItem
    }

    private suspend fun syncAccountTypeBinding(
        uid: String,
        accountId: String,
        customBinding: Formatters.AccountTypeBinding?
    ) {
        val firestore = db ?: return
        val bindingId = "${Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_$accountId"
        val path = "users/$uid/budgetItems/$bindingId"
        val ref = firestore.collection("users").document(uid).collection("budgetItems").document(bindingId)

        val snap = try {
            getDocCacheFirst(ref)
        } catch (err: Exception) {
            FirebaseConfig.handleFirestoreError(auth, err, OperationType.WRITE, path)
        }

        if (customBinding == null) {
            if (snap?.exists() == true) {
                commitWrite({ ref.delete().await() }, OperationType.DELETE, path)
            }
            return
        }

        val cleanName = Formatters.clampString(customBinding.name, ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH)
            .ifEmpty { "কাস্টম ধরন" }

        if (snap?.exists() == true) {
            val existingParent = snap.getString("parentId")
            if (existingParent != customBinding.typeKey) {
                commitWrite({ ref.delete().await() }, OperationType.DELETE, path)
                commitWrite(
                    {
                        ref.set(
                            mapOf(
                                "ownerId" to uid,
                                "monthKey" to Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
                                "categoryKey" to Formatters.ACCOUNT_TYPE_MAP_CATEGORY_KEY,
                                "nodeId" to accountId,
                                "parentId" to customBinding.typeKey,
                                "level" to 1,
                                "name" to cleanName,
                                "limit" to 0.0,
                                "hidden" to false,
                                "createdAt" to FieldValue.serverTimestamp(),
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                        ).await()
                    },
                    OperationType.CREATE,
                    path
                )
            } else {
                commitWrite(
                    {
                        ref.update(
                            mapOf(
                                "name" to cleanName,
                                "limit" to 0.0,
                                "hidden" to false,
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                        ).await()
                    },
                    OperationType.UPDATE,
                    path
                )
            }
        } else {
            commitWrite(
                {
                    ref.set(
                        mapOf(
                            "ownerId" to uid,
                            "monthKey" to Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
                            "categoryKey" to Formatters.ACCOUNT_TYPE_MAP_CATEGORY_KEY,
                            "nodeId" to accountId,
                            "parentId" to customBinding.typeKey,
                            "level" to 1,
                            "name" to cleanName,
                            "limit" to 0.0,
                            "hidden" to false,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.CREATE,
                path
            )
        }
    }

    suspend fun createAccount(
        uid: String,
        name: String,
        accountType: DefaultAccountType,
        initialBalance: Double,
        customBinding: Formatters.AccountTypeBinding? = null
    ): String {
        val cleanBalance = Formatters.roundMoney(initialBalance)
            .coerceIn(0.0, ValidationLimits.MAX_BALANCE_AMOUNT)
        val cleanName = Formatters.clampString(name, ValidationLimits.MAX_ACCOUNT_NAME_LENGTH)

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val id = generateLocalId("acc")
            val now = nowIso()
            val acc = Account(
                id = id,
                ownerId = uid,
                name = cleanName,
                accountType = accountType.key,
                balance = cleanBalance,
                initialBalance = cleanBalance,
                createdAt = now,
                updatedAt = now
            )
            val nextItems = if (customBinding != null) {
                applyLocalAccountTypeBinding(uid, store.budgetItems, id, customBinding)
            } else {
                store.budgetItems
            }
            writeLocalStore(store.copy(accounts = store.accounts + acc, budgetItems = nextItems))
            return id
        }

        val firestore = db ?: return ""
        val newRef = firestore.collection("users").document(uid).collection("accounts").document()
        val path = "users/$uid/accounts/${newRef.id}"
        commitWrite(
            {
                newRef.set(
                    mapOf(
                        "ownerId" to uid,
                        "name" to cleanName,
                        "accountType" to accountType.key,
                        "balance" to cleanBalance,
                        "initialBalance" to cleanBalance,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            },
            OperationType.CREATE,
            path
        )
        if (customBinding != null) {
            syncAccountTypeBinding(uid, newRef.id, customBinding)
        }
        return newRef.id
    }

    suspend fun updateAccountInfo(
        uid: String,
        accountId: String,
        name: String,
        accountType: DefaultAccountType,
        customBinding: Formatters.AccountTypeBinding? = null
    ) {
        val cleanName = Formatters.clampString(name, ValidationLimits.MAX_ACCOUNT_NAME_LENGTH)
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val nextAccounts = store.accounts.map { acc ->
                if (acc.id == accountId) acc.copy(name = cleanName, accountType = accountType.key, updatedAt = now)
                else acc
            }
            val nextItems = applyLocalAccountTypeBinding(uid, store.budgetItems, accountId, customBinding)
            writeLocalStore(store.copy(accounts = nextAccounts, budgetItems = nextItems))
            return
        }

        val firestore = db ?: return
        val path = "users/$uid/accounts/$accountId"
        commitWrite(
            {
                firestore.collection("users").document(uid).collection("accounts")
                    .document(accountId)
                    .update(
                        mapOf(
                            "name" to cleanName,
                            "accountType" to accountType.key,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
            },
            OperationType.UPDATE,
            path
        )
        syncAccountTypeBinding(uid, accountId, customBinding)
    }

    suspend fun deleteAccount(uid: String, accountId: String) {
        val bindingId = "${Formatters.ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_$accountId"
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            writeLocalStore(
                store.copy(
                    accounts = store.accounts.filter { it.id != accountId },
                    budgetItems = store.budgetItems.filter { it.id != bindingId }
                )
            )
            return
        }

        val firestore = db ?: return
        val path = "users/$uid/accounts/$accountId"
        commitWrite(
            {
                firestore.collection("users").document(uid).collection("accounts")
                    .document(accountId).delete().await()
            },
            OperationType.DELETE,
            path
        )
        val bindingRef = firestore.collection("users").document(uid)
            .collection("budgetItems").document(bindingId)
        try {
            val snap = getDocCacheFirst(bindingRef)
            if (snap?.exists() == true) {
                commitWrite(
                    { bindingRef.delete().await() },
                    OperationType.DELETE,
                    "users/$uid/budgetItems/$bindingId"
                )
            }
        } catch (_: Exception) {
            // Best-effort cleanup
        }
    }

    suspend fun saveMonthlyBudget(
        uid: String,
        monthKey: String,
        totalLimit: Double,
        categoryLimits: CategoryLimits,
        notes: String,
        isExisting: Boolean
    ) {
        val sanitized = CategoryLimits(
            food = Formatters.roundMoney(categoryLimits.food).coerceAtLeast(0.0),
            housing = Formatters.roundMoney(categoryLimits.housing).coerceAtLeast(0.0),
            utilities = Formatters.roundMoney(categoryLimits.utilities).coerceAtLeast(0.0),
            education = Formatters.roundMoney(categoryLimits.education).coerceAtLeast(0.0),
            health = Formatters.roundMoney(categoryLimits.health).coerceAtLeast(0.0),
            transport = Formatters.roundMoney(categoryLimits.transport).coerceAtLeast(0.0),
            shopping = Formatters.roundMoney(categoryLimits.shopping).coerceAtLeast(0.0),
            others = Formatters.roundMoney(categoryLimits.others).coerceAtLeast(0.0)
        )
        val cleanTotal = Formatters.roundMoney(totalLimit).coerceIn(0.0, ValidationLimits.MAX_BALANCE_AMOUNT)
        val cleanNotes = Formatters.clampString(notes, ValidationLimits.MAX_BUDGET_NOTES_LENGTH)

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val existing = store.budgets.firstOrNull { it.monthKey == monthKey || it.id == monthKey }
            val nextBudget = MonthlyBudget(
                id = monthKey,
                ownerId = uid,
                monthKey = monthKey,
                totalLimit = cleanTotal,
                categoryLimits = sanitized,
                notes = cleanNotes,
                createdAt = existing?.createdAt ?: now,
                updatedAt = now
            )
            writeLocalStore(
                store.copy(
                    budgets = store.budgets.filter { it.monthKey != monthKey && it.id != monthKey } + nextBudget
                )
            )
            return
        }

        val firestore = db ?: return
        val path = "users/$uid/budgets/$monthKey"
        val ref = firestore.collection("users").document(uid).collection("budgets").document(monthKey)
        if (isExisting) {
            commitWrite(
                {
                    ref.update(
                        mapOf(
                            "totalLimit" to cleanTotal,
                            "categoryLimits" to sanitized.toMap(),
                            "notes" to cleanNotes,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.UPDATE,
                path
            )
        } else {
            commitWrite(
                {
                    ref.set(
                        mapOf(
                            "ownerId" to uid,
                            "monthKey" to monthKey,
                            "totalLimit" to cleanTotal,
                            "categoryLimits" to sanitized.toMap(),
                            "notes" to cleanNotes,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.CREATE,
                path
            )
        }
    }

    suspend fun saveBudgetItem(
        uid: String,
        monthKey: String,
        categoryKey: String,
        nodeId: String,
        parentId: String,
        level: Int,
        name: String,
        limit: Double,
        hidden: Boolean = false,
        existingItemId: String? = null
    ): String {
        val itemId = existingItemId ?: "${monthKey}_$nodeId"
        val cleanName = Formatters.clampString(name, ValidationLimits.MAX_NODE_NAME_LENGTH)
        val cleanLimit = Formatters.roundMoney(limit).coerceIn(0.0, ValidationLimits.MAX_BALANCE_AMOUNT)

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val existing = store.budgetItems.firstOrNull { it.id == itemId }
            val nextItem = existing?.copy(
                name = cleanName,
                limit = cleanLimit,
                hidden = hidden,
                updatedAt = now
            ) ?: BudgetItem(
                id = itemId,
                ownerId = uid,
                monthKey = monthKey,
                categoryKey = categoryKey,
                nodeId = nodeId,
                parentId = parentId,
                level = level,
                name = cleanName,
                limit = cleanLimit,
                hidden = hidden,
                createdAt = now,
                updatedAt = now
            )
            writeLocalStore(
                store.copy(budgetItems = store.budgetItems.filter { it.id != itemId } + nextItem)
            )
            return itemId
        }

        val firestore = db ?: return itemId
        val path = "users/$uid/budgetItems/$itemId"
        val ref = firestore.collection("users").document(uid).collection("budgetItems").document(itemId)
        val snap = try {
            getDocCacheFirst(ref)
        } catch (err: Exception) {
            FirebaseConfig.handleFirestoreError(auth, err, OperationType.WRITE, path)
        }
        val docExists = snap?.exists() ?: (existingItemId != null)
        if (docExists) {
            commitWrite(
                {
                    ref.update(
                        mapOf(
                            "name" to cleanName,
                            "limit" to cleanLimit,
                            "hidden" to hidden,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.UPDATE,
                path
            )
        } else {
            commitWrite(
                {
                    ref.set(
                        mapOf(
                            "ownerId" to uid,
                            "monthKey" to monthKey,
                            "categoryKey" to categoryKey,
                            "nodeId" to nodeId,
                            "parentId" to parentId,
                            "level" to level,
                            "name" to cleanName,
                            "limit" to cleanLimit,
                            "hidden" to hidden,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                },
                OperationType.CREATE,
                path
            )
        }
        return itemId
    }

    suspend fun deleteOrHideBudgetNode(
        uid: String,
        monthKey: String,
        categoryKey: String,
        nodeId: String,
        parentId: String,
        level: Int,
        name: String,
        isCustom: Boolean,
        savedItemId: String?,
        childSavedItemIds: List<String> = emptyList()
    ) {
        if (isLocalGuest(uid)) {
            if (isCustom && savedItemId != null) {
                val removeIds = (childSavedItemIds + savedItemId).toSet()
                val store = readLocalStore()
                writeLocalStore(
                    store.copy(budgetItems = store.budgetItems.filter { !removeIds.contains(it.id) })
                )
                return
            }
            saveBudgetItem(
                uid = uid,
                monthKey = monthKey,
                categoryKey = categoryKey,
                nodeId = nodeId,
                parentId = parentId,
                level = level,
                name = name,
                limit = 0.0,
                hidden = true,
                existingItemId = savedItemId
            )
            if (childSavedItemIds.isNotEmpty()) {
                val childSet = childSavedItemIds.toSet()
                val store = readLocalStore()
                writeLocalStore(
                    store.copy(budgetItems = store.budgetItems.filter { !childSet.contains(it.id) })
                )
            }
            return
        }

        val firestore = db ?: return
        if (isCustom && savedItemId != null) {
            val batch = firestore.batch()
            batch.delete(
                firestore.collection("users").document(uid).collection("budgetItems").document(savedItemId)
            )
            for (childId in childSavedItemIds) {
                batch.delete(
                    firestore.collection("users").document(uid).collection("budgetItems").document(childId)
                )
            }
            commitWrite({ batch.commit().await() }, OperationType.DELETE, "users/$uid/budgetItems/$savedItemId")
            return
        }

        saveBudgetItem(
            uid = uid,
            monthKey = monthKey,
            categoryKey = categoryKey,
            nodeId = nodeId,
            parentId = parentId,
            level = level,
            name = name,
            limit = 0.0,
            hidden = true,
            existingItemId = savedItemId
        )
        if (childSavedItemIds.isNotEmpty()) {
            val batch = firestore.batch()
            for (childId in childSavedItemIds) {
                batch.delete(
                    firestore.collection("users").document(uid).collection("budgetItems").document(childId)
                )
            }
            commitWrite({ batch.commit().await() }, OperationType.DELETE, "users/$uid/budgetItems")
        }
    }

    suspend fun addExpenseAtomic(uid: String, account: Account, input: ExpenseInput): String {
        val cleanAmount = Formatters.roundMoney(input.amount)
            .coerceIn(0.01, ValidationLimits.MAX_MONETARY_AMOUNT)
        val monthKey = input.date.take(7)

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val targetAcc = store.accounts.firstOrNull { it.id == account.id }
                ?: throw IllegalStateException("নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।")
            val id = generateLocalId("exp")
            val now = nowIso()
            val expense = Expense(
                id = id,
                ownerId = uid,
                accountId = targetAcc.id,
                accountName = Formatters.clampString(
                    targetAcc.name.ifEmpty { account.name },
                    ValidationLimits.MAX_ACCOUNT_NAME_LENGTH
                ),
                category = input.category,
                categoryName = input.categoryName?.let { Formatters.clampString(it, 60) },
                subCategoryId = input.subCategoryId?.let { Formatters.clampString(it, 80) },
                subCategoryName = input.subCategoryName?.let { Formatters.clampString(it, 60) },
                subSubCategoryId = input.subSubCategoryId?.let { Formatters.clampString(it, 80) },
                subSubCategoryName = input.subSubCategoryName?.let { Formatters.clampString(it, 60) },
                amount = cleanAmount,
                date = input.date,
                monthKey = monthKey,
                title = Formatters.clampString(input.title, ValidationLimits.MAX_EXPENSE_TITLE_LENGTH),
                location = Formatters.clampString(input.location, ValidationLimits.MAX_LOCATION_LENGTH),
                member = Formatters.clampString(
                    input.member.ifBlank { "পরিবার (যৌথ)" },
                    ValidationLimits.MAX_MEMBER_LENGTH
                ),
                createdAt = now,
                updatedAt = now
            )
            val nextAccounts = store.accounts.map { a ->
                if (a.id == targetAcc.id) {
                    a.copy(balance = Formatters.roundMoney(a.balance - cleanAmount), updatedAt = now)
                } else a
            }
            writeLocalStore(
                store.copy(accounts = nextAccounts, expenses = listOf(expense) + store.expenses)
            )
            return id
        }

        val firestore = db ?: return ""
        val expenseRef = firestore.collection("users").document(uid).collection("expenses").document()
        val accountRef = firestore.collection("users").document(uid).collection("accounts").document(account.id)
        val path = "users/$uid/expenses/${expenseRef.id}"

        var accountName = account.name
        val accSnap = try {
            getDocCacheFirst(accountRef)
        } catch (_: Exception) {
            null
        }
        if (accSnap != null) {
            if (!accSnap.exists()) {
                throw IllegalStateException("নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।")
            }
            accountName = accSnap.getString("name") ?: account.name
        }

        val data = mutableMapOf<String, Any>(
            "ownerId" to uid,
            "accountId" to account.id,
            "accountName" to Formatters.clampString(accountName, ValidationLimits.MAX_ACCOUNT_NAME_LENGTH),
            "category" to input.category,
            "amount" to cleanAmount,
            "date" to input.date,
            "monthKey" to monthKey,
            "title" to Formatters.clampString(input.title, ValidationLimits.MAX_EXPENSE_TITLE_LENGTH),
            "location" to Formatters.clampString(input.location, ValidationLimits.MAX_LOCATION_LENGTH),
            "member" to Formatters.clampString(
                input.member.ifBlank { "পরিবার (যৌথ)" },
                ValidationLimits.MAX_MEMBER_LENGTH
            ),
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        input.categoryName?.takeIf { it.isNotBlank() }?.let { data["categoryName"] = Formatters.clampString(it, 60) }
        input.subCategoryId?.takeIf { it.isNotBlank() }?.let { data["subCategoryId"] = Formatters.clampString(it, 80) }
        input.subCategoryName?.takeIf { it.isNotBlank() }?.let { data["subCategoryName"] = Formatters.clampString(it, 60) }
        input.subSubCategoryId?.takeIf { it.isNotBlank() }?.let { data["subSubCategoryId"] = Formatters.clampString(it, 80) }
        input.subSubCategoryName?.takeIf { it.isNotBlank() }?.let { data["subSubCategoryName"] = Formatters.clampString(it, 60) }

        val batch = firestore.batch()
        batch.set(expenseRef, data)
        batch.update(
            accountRef,
            mapOf(
                "balance" to FieldValue.increment(-cleanAmount),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        commitWrite({ batch.commit().await() }, OperationType.CREATE, path)
        return expenseRef.id
    }

    suspend fun updateExpenseMetadata(
        uid: String,
        expenseId: String,
        title: String,
        category: String,
        categoryName: String?,
        subCategoryId: String?,
        subCategoryName: String?,
        subSubCategoryId: String?,
        subSubCategoryName: String?,
        location: String,
        member: String,
        date: String
    ) {
        val monthKey = date.take(7)
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val nextExpenses = store.expenses.map { ex ->
                if (ex.id == expenseId) {
                    ex.copy(
                        title = Formatters.clampString(title, ValidationLimits.MAX_EXPENSE_TITLE_LENGTH),
                        category = category,
                        categoryName = Formatters.clampString(categoryName.orEmpty(), 60),
                        subCategoryId = Formatters.clampString(subCategoryId.orEmpty(), 80),
                        subCategoryName = Formatters.clampString(subCategoryName.orEmpty(), 60),
                        subSubCategoryId = Formatters.clampString(subSubCategoryId.orEmpty(), 80),
                        subSubCategoryName = Formatters.clampString(subSubCategoryName.orEmpty(), 60),
                        location = Formatters.clampString(location, ValidationLimits.MAX_LOCATION_LENGTH),
                        member = Formatters.clampString(member.ifBlank { "পরিবার (যৌথ)" }, ValidationLimits.MAX_MEMBER_LENGTH),
                        date = date,
                        monthKey = monthKey,
                        updatedAt = now
                    )
                } else ex
            }
            writeLocalStore(store.copy(expenses = nextExpenses))
            return
        }

        val firestore = db ?: return
        val path = "users/$uid/expenses/$expenseId"
        val ref = firestore.collection("users").document(uid).collection("expenses").document(expenseId)
        commitWrite(
            {
                ref.update(
                    mapOf(
                        "title" to Formatters.clampString(title, ValidationLimits.MAX_EXPENSE_TITLE_LENGTH),
                        "category" to category,
                        "categoryName" to Formatters.clampString(categoryName.orEmpty(), 60),
                        "subCategoryId" to Formatters.clampString(subCategoryId.orEmpty(), 80),
                        "subCategoryName" to Formatters.clampString(subCategoryName.orEmpty(), 60),
                        "subSubCategoryId" to Formatters.clampString(subSubCategoryId.orEmpty(), 80),
                        "subSubCategoryName" to Formatters.clampString(subSubCategoryName.orEmpty(), 60),
                        "location" to Formatters.clampString(location, ValidationLimits.MAX_LOCATION_LENGTH),
                        "member" to Formatters.clampString(
                            member.ifBlank { "পরিবার (যৌথ)" },
                            ValidationLimits.MAX_MEMBER_LENGTH
                        ),
                        "date" to date,
                        "monthKey" to monthKey,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            },
            OperationType.UPDATE,
            path
        )
    }

    suspend fun deleteExpenseAtomic(uid: String, expense: Expense) {
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val restoreAmt = Formatters.roundMoney(expense.amount)
            writeLocalStore(
                store.copy(
                    expenses = store.expenses.filter { it.id != expense.id },
                    accounts = store.accounts.map { a ->
                        if (a.id == expense.accountId) {
                            a.copy(balance = Formatters.roundMoney(a.balance + restoreAmt), updatedAt = now)
                        } else a
                    }
                )
            )
            return
        }

        val firestore = db ?: return
        val expenseRef = firestore.collection("users").document(uid).collection("expenses").document(expense.id)
        val accountRef = firestore.collection("users").document(uid).collection("accounts").document(expense.accountId)
        val path = "users/$uid/expenses/${expense.id}"
        val accountExists = try {
            getDocCacheFirst(accountRef)?.exists() == true
        } catch (_: Exception) {
            false
        }

        val batch = firestore.batch()
        batch.delete(expenseRef)
        if (accountExists) {
            batch.update(
                accountRef,
                mapOf(
                    "balance" to FieldValue.increment(Formatters.roundMoney(expense.amount)),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        commitWrite({ batch.commit().await() }, OperationType.DELETE, path)
    }

    suspend fun addDepositAtomic(
        uid: String,
        account: Account,
        amount: Double,
        source: String,
        date: String
    ): String {
        val cleanAmount = Formatters.roundMoney(amount)
            .coerceIn(0.01, ValidationLimits.MAX_MONETARY_AMOUNT)
        val monthKey = date.take(7)

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val targetAcc = store.accounts.firstOrNull { it.id == account.id }
                ?: throw IllegalStateException("নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।")
            val id = generateLocalId("dep")
            val now = nowIso()
            val deposit = Deposit(
                id = id,
                ownerId = uid,
                accountId = targetAcc.id,
                accountName = Formatters.clampString(
                    targetAcc.name.ifEmpty { account.name },
                    ValidationLimits.MAX_ACCOUNT_NAME_LENGTH
                ),
                amount = cleanAmount,
                source = Formatters.clampString(source, ValidationLimits.MAX_DEPOSIT_SOURCE_LENGTH),
                date = date,
                monthKey = monthKey,
                createdAt = now
            )
            writeLocalStore(
                store.copy(
                    accounts = store.accounts.map { a ->
                        if (a.id == targetAcc.id) {
                            a.copy(balance = Formatters.roundMoney(a.balance + cleanAmount), updatedAt = now)
                        } else a
                    },
                    deposits = listOf(deposit) + store.deposits
                )
            )
            return id
        }

        val firestore = db ?: return ""
        val depositRef = firestore.collection("users").document(uid).collection("deposits").document()
        val accountRef = firestore.collection("users").document(uid).collection("accounts").document(account.id)
        val path = "users/$uid/deposits/${depositRef.id}"

        var accountName = account.name
        val accSnap = try {
            getDocCacheFirst(accountRef)
        } catch (_: Exception) {
            null
        }
        if (accSnap != null) {
            if (!accSnap.exists()) {
                throw IllegalStateException("নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।")
            }
            accountName = accSnap.getString("name") ?: account.name
        }

        val batch = firestore.batch()
        batch.set(
            depositRef,
            mapOf(
                "ownerId" to uid,
                "accountId" to account.id,
                "accountName" to Formatters.clampString(accountName, ValidationLimits.MAX_ACCOUNT_NAME_LENGTH),
                "amount" to cleanAmount,
                "source" to Formatters.clampString(source, ValidationLimits.MAX_DEPOSIT_SOURCE_LENGTH),
                "date" to date,
                "monthKey" to monthKey,
                "createdAt" to FieldValue.serverTimestamp()
            )
        )
        batch.update(
            accountRef,
            mapOf(
                "balance" to FieldValue.increment(cleanAmount),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        commitWrite({ batch.commit().await() }, OperationType.CREATE, path)
        return depositRef.id
    }

    suspend fun deleteDepositAtomic(uid: String, deposit: Deposit) {
        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val deduct = Formatters.roundMoney(deposit.amount)
            writeLocalStore(
                store.copy(
                    deposits = store.deposits.filter { it.id != deposit.id },
                    accounts = store.accounts.map { a ->
                        if (a.id == deposit.accountId) {
                            a.copy(balance = Formatters.roundMoney(a.balance - deduct), updatedAt = now)
                        } else a
                    }
                )
            )
            return
        }

        val firestore = db ?: return
        val depositRef = firestore.collection("users").document(uid).collection("deposits").document(deposit.id)
        val accountRef = firestore.collection("users").document(uid).collection("accounts").document(deposit.accountId)
        val path = "users/$uid/deposits/${deposit.id}"
        val accountExists = try {
            getDocCacheFirst(accountRef)?.exists() == true
        } catch (_: Exception) {
            false
        }
        val batch = firestore.batch()
        batch.delete(depositRef)
        if (accountExists) {
            batch.update(
                accountRef,
                mapOf(
                    "balance" to FieldValue.increment(-Formatters.roundMoney(deposit.amount)),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        commitWrite({ batch.commit().await() }, OperationType.DELETE, path)
    }

    suspend fun seedSampleFamilyData(uid: String, monthKey: String) {
        val bankInit = 65000.0
        val cashInit = 14000.0
        val mobileInit = 11500.0
        val totalBudget = Formatters.DEFAULT_CATEGORY_LIMITS.toMap().values.sum()

        if (isLocalGuest(uid)) {
            val store = readLocalStore()
            val now = nowIso()
            val bankAcc = Account(generateLocalId("acc"), uid, "পারিবারিক ব্যাংক অ্যাকাউন্ট", "bank", bankInit, bankInit, now, now)
            val cashAcc = Account(generateLocalId("acc"), uid, "হাতের ক্যাশ (বাসা)", "cash", cashInit, cashInit, now, now)
            val mobileAcc = Account(generateLocalId("acc"), uid, "বিকাশ পারিবারিক ওয়ালেট", "mobile", mobileInit, mobileInit, now, now)
            val nextWs = UserWorkspace(
                ownerId = uid,
                familyName = store.workspace?.familyName ?: "আমার পরিবার",
                currency = store.workspace?.currency ?: "BDT",
                seeded = true,
                createdAt = store.workspace?.createdAt ?: now,
                updatedAt = now
            )
            val existingBudget = store.budgets.firstOrNull { it.monthKey == monthKey || it.id == monthKey }
            val nextBudget = MonthlyBudget(
                id = monthKey,
                ownerId = uid,
                monthKey = monthKey,
                totalLimit = totalBudget,
                categoryLimits = Formatters.DEFAULT_CATEGORY_LIMITS,
                notes = "নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা",
                createdAt = existingBudget?.createdAt ?: now,
                updatedAt = now
            )
            writeLocalStore(
                store.copy(
                    workspace = nextWs,
                    accounts = store.accounts + listOf(bankAcc, cashAcc, mobileAcc),
                    budgets = store.budgets.filter { it.monthKey != monthKey && it.id != monthKey } + nextBudget
                )
            )
            seedSampleExpenses(uid, monthKey, bankAcc, cashAcc, mobileAcc)
            return
        }

        val firestore = db ?: return
        val userRef = firestore.collection("users").document(uid)
        val bankRef = firestore.collection("users").document(uid).collection("accounts").document()
        val cashRef = firestore.collection("users").document(uid).collection("accounts").document()
        val mobileRef = firestore.collection("users").document(uid).collection("accounts").document()
        val budgetRef = firestore.collection("users").document(uid).collection("budgets").document(monthKey)

        val batch = firestore.batch()
        val userSnap = getDocCacheFirst(userRef)
        if (userSnap?.exists() == true) {
            batch.update(userRef, mapOf("seeded" to true, "updatedAt" to FieldValue.serverTimestamp()))
        }
        batch.set(
            bankRef,
            mapOf(
                "ownerId" to uid,
                "name" to "পারিবারিক ব্যাংক অ্যাকাউন্ট",
                "accountType" to "bank",
                "balance" to bankInit,
                "initialBalance" to bankInit,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.set(
            cashRef,
            mapOf(
                "ownerId" to uid,
                "name" to "হাতের ক্যাশ (বাসা)",
                "accountType" to "cash",
                "balance" to cashInit,
                "initialBalance" to cashInit,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.set(
            mobileRef,
            mapOf(
                "ownerId" to uid,
                "name" to "বিকাশ পারিবারিক ওয়ালেট",
                "accountType" to "mobile",
                "balance" to mobileInit,
                "initialBalance" to mobileInit,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        val budgetSnap = getDocCacheFirst(budgetRef)
        if (budgetSnap?.exists() == true) {
            batch.update(
                budgetRef,
                mapOf(
                    "totalLimit" to totalBudget,
                    "categoryLimits" to Formatters.DEFAULT_CATEGORY_LIMITS.toMap(),
                    "notes" to "নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        } else {
            batch.set(
                budgetRef,
                mapOf(
                    "ownerId" to uid,
                    "monthKey" to monthKey,
                    "totalLimit" to totalBudget,
                    "categoryLimits" to Formatters.DEFAULT_CATEGORY_LIMITS.toMap(),
                    "notes" to "নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা",
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        commitWrite({ batch.commit().await() }, OperationType.WRITE, "users/$uid")

        val bankAcc = Account(bankRef.id, uid, "পারিবারিক ব্যাংক অ্যাকাউন্ট", "bank", bankInit, bankInit)
        val cashAcc = Account(cashRef.id, uid, "হাতের ক্যাশ (বাসা)", "cash", cashInit, cashInit)
        val mobileAcc = Account(mobileRef.id, uid, "বিকাশ পারিবারিক ওয়ালেট", "mobile", mobileInit, mobileInit)
        seedSampleExpenses(uid, monthKey, bankAcc, cashAcc, mobileAcc)
    }

    private suspend fun seedSampleExpenses(
        uid: String,
        monthKey: String,
        bankAcc: Account,
        cashAcc: Account,
        mobileAcc: Account
    ) {
        addExpenseAtomic(
            uid,
            bankAcc,
            ExpenseInput(
                accountId = bankAcc.id,
                category = "housing",
                subCategoryId = "housing_rent",
                subCategoryName = "বাসা ভাড়া ও সার্ভিস চার্জ",
                subSubCategoryId = "housing_rent_main",
                subSubCategoryName = "মূল বাসা ভাড়া",
                amount = 18000.0,
                date = "$monthKey-01",
                title = "মাসিক বাসা ভাড়া",
                location = "বাসা / বাড়িওয়ালা",
                member = "পরিবার (যৌথ)"
            )
        )
        addExpenseAtomic(
            uid,
            mobileAcc,
            ExpenseInput(
                accountId = mobileAcc.id,
                category = "utilities",
                subCategoryId = "util_home",
                subCategoryName = "বাসাবাড়ির মূল বিল",
                subSubCategoryId = "util_home_elec",
                subSubCategoryName = "বিদ্যুৎ বিল",
                amount = 2450.0,
                date = "$monthKey-03",
                title = "বিদ্যুৎ ও ওয়াইফাই বিল",
                location = "অনলাইন পেমেন্ট",
                member = "বাবা"
            )
        )
        addExpenseAtomic(
            uid,
            cashAcc,
            ExpenseInput(
                accountId = cashAcc.id,
                category = "food",
                subCategoryId = "food_raw",
                subCategoryName = "কাঁচাবাজার",
                subSubCategoryId = "food_raw_meat",
                subSubCategoryName = "মাছ ও মাংস",
                amount = 3200.0,
                date = "$monthKey-04",
                title = "সাপ্তাহিক মাছ, মাংস ও সবজি বাজার",
                location = "কাঁচাবাজার",
                member = "মা"
            )
        )
        addExpenseAtomic(
            uid,
            bankAcc,
            ExpenseInput(
                accountId = bankAcc.id,
                category = "education",
                subCategoryId = "edu_tuition",
                subCategoryName = "প্রাতিষ্ঠানিক খরচ",
                subSubCategoryId = "edu_tuition_school",
                subSubCategoryName = "স্কুল / কলেজ বেতন",
                amount = 4500.0,
                date = "$monthKey-05",
                title = "স্কুল বেতন ও বই-খাতা",
                location = "স্কুল ক্যাম্পাস",
                member = "সন্তান"
            )
        )
        addExpenseAtomic(
            uid,
            cashAcc,
            ExpenseInput(
                accountId = cashAcc.id,
                category = "health",
                subCategoryId = "health_med",
                subCategoryName = "ওষুধ ও স্বাস্থ্যসেবা",
                subSubCategoryId = "health_med_regular",
                subSubCategoryName = "নিয়মিত ওষুধ",
                amount = 1350.0,
                date = "$monthKey-06",
                title = "নিয়মিত ওষুধ ও ভিটামিন",
                location = "পাড়ার ফার্মেসি",
                member = "মা"
            )
        )
    }

    fun buildBackupJson(
        workspace: UserWorkspace?,
        accounts: List<Account>,
        budgets: List<MonthlyBudget>,
        budgetItems: List<BudgetItem>,
        expenses: List<Expense>,
        deposits: List<Deposit>
    ): String {
        val payload = FamilyBudgetBackupPayload(
            app = "grihakosh-family-budget",
            version = 1,
            syncedAt = nowIso(),
            workspace = BackupWorkspacePayload(
                familyName = workspace?.familyName ?: "আমার পরিবার",
                currency = workspace?.currency ?: "BDT"
            ),
            accounts = accounts.map { it.copy(ownerId = "", createdAt = null, updatedAt = null) },
            budgets = budgets.map { it.copy(ownerId = "", createdAt = null, updatedAt = null) },
            budgetItems = budgetItems.map { it.copy(ownerId = "", createdAt = null, updatedAt = null) },
            expenses = expenses.map { it.copy(ownerId = "", createdAt = null, updatedAt = null) },
            deposits = deposits.map { it.copy(ownerId = "", createdAt = null) }
        )
        return prettyGson.toJson(payload)
    }

    fun parseBackupJson(rawJson: String): FamilyBudgetBackupPayload {
        val parsed = gson.fromJson(rawJson, FamilyBudgetBackupPayload::class.java)
            ?: throw IllegalArgumentException("ফাইলটি সঠিক গৃহকোষ JSON ব্যাকআপ নয়।")
        if (parsed.app != "grihakosh-family-budget") {
            throw IllegalArgumentException("ফাইলটি সঠিক গৃহকোষ JSON ব্যাকআপ নয়।")
        }
        return parsed
    }

    suspend fun restoreBackup(
        uid: String,
        backup: FamilyBudgetBackupPayload,
        existingAccounts: List<Account>,
        existingBudgets: List<MonthlyBudget>,
        existingExpenses: List<Expense>,
        existingDeposits: List<Deposit>
    ): RestoreResult {
        updateWorkspaceProfile(
            uid,
            backup.workspace.familyName.ifBlank { "আমার পরিবার" },
            CurrencyCode.fromCode(backup.workspace.currency)
        )

        val existingAccMap = existingAccounts.associateBy { it.id }
        val existingBudgetKeys = existingBudgets.map { it.monthKey }.toSet()
        val existingExpenseIds = existingExpenses.map { it.id }.toSet()
        val existingExpenseSigs = existingExpenses.map { "${it.date}|${it.amount}|${it.title}|${it.accountId}" }.toSet()
        val existingDepositIds = existingDeposits.map { it.id }.toSet()
        val existingDepositSigs = existingDeposits.map { "${it.date}|${it.amount}|${it.source}|${it.accountId}" }.toSet()

        val missingDeposits = backup.deposits.filter { d ->
            !existingDepositIds.contains(d.id) &&
                !existingDepositSigs.contains("${d.date}|${d.amount}|${d.source}|${d.accountId}")
        }
        val missingExpenses = backup.expenses.filter { e ->
            !existingExpenseIds.contains(e.id) &&
                !existingExpenseSigs.contains("${e.date}|${e.amount}|${e.title}|${e.accountId}")
        }

        val liveAccMap = existingAccounts.associateBy { it.id }.toMutableMap()

        for (acc in backup.accounts) {
            val safeType = DefaultAccountType.fromKey(acc.accountType)
            val cleanAccName = Formatters.clampString(acc.name, ValidationLimits.MAX_ACCOUNT_NAME_LENGTH)
                .ifEmpty { "অ্যাকাউন্ট" }
            if (existingAccMap.containsKey(acc.id)) {
                updateAccountInfo(uid, acc.id, cleanAccName, safeType, null)
            } else {
                val sumExp = missingExpenses.filter { it.accountId == acc.id }.sumOf { it.amount }
                val sumDep = missingDeposits.filter { it.accountId == acc.id }.sumOf { it.amount }
                val startingBal = Formatters.roundMoney(acc.balance + sumExp - sumDep).coerceAtLeast(0.0)
                if (isLocalGuest(uid)) {
                    val store = readLocalStore()
                    val now = nowIso()
                    val createdAcc = Account(
                        id = acc.id,
                        ownerId = uid,
                        name = cleanAccName,
                        accountType = safeType.key,
                        balance = startingBal,
                        initialBalance = startingBal,
                        createdAt = now,
                        updatedAt = now
                    )
                    writeLocalStore(store.copy(accounts = store.accounts + createdAcc))
                    liveAccMap[acc.id] = createdAcc
                } else {
                    val firestore = db
                    if (firestore != null) {
                        val accPath = "users/$uid/accounts/${acc.id}"
                        commitWrite(
                            {
                                firestore.collection("users").document(uid).collection("accounts")
                                    .document(acc.id)
                                    .set(
                                        mapOf(
                                            "ownerId" to uid,
                                            "name" to cleanAccName,
                                            "accountType" to safeType.key,
                                            "balance" to startingBal,
                                            "initialBalance" to startingBal,
                                            "createdAt" to FieldValue.serverTimestamp(),
                                            "updatedAt" to FieldValue.serverTimestamp()
                                        )
                                    ).await()
                            },
                            OperationType.CREATE,
                            accPath
                        )
                        liveAccMap[acc.id] = Account(
                            id = acc.id,
                            ownerId = uid,
                            name = cleanAccName,
                            accountType = safeType.key,
                            balance = startingBal,
                            initialBalance = startingBal
                        )
                    }
                }
            }
        }

        var importedBudgets = 0
        for (b in backup.budgets) {
            saveMonthlyBudget(
                uid = uid,
                monthKey = b.monthKey,
                totalLimit = b.totalLimit,
                categoryLimits = b.categoryLimits,
                notes = b.notes,
                isExisting = existingBudgetKeys.contains(b.monthKey)
            )
            importedBudgets += 1
        }

        for (item in backup.budgetItems) {
            saveBudgetItem(
                uid = uid,
                monthKey = item.monthKey,
                categoryKey = item.categoryKey,
                nodeId = item.nodeId,
                parentId = item.parentId,
                level = item.level,
                name = item.name,
                limit = item.limit,
                hidden = item.hidden,
                existingItemId = item.id.takeIf { it.isNotBlank() }
            )
        }

        var importedDeposits = 0
        for (dep in missingDeposits) {
            val target = liveAccMap[dep.accountId] ?: continue
            addDepositAtomic(uid, target, dep.amount, dep.source, dep.date)
            importedDeposits += 1
        }

        var importedExpenses = 0
        for (ex in missingExpenses) {
            val target = liveAccMap[ex.accountId] ?: continue
            addExpenseAtomic(
                uid,
                target,
                ExpenseInput(
                    accountId = target.id,
                    category = ex.category,
                    categoryName = ex.categoryName,
                    subCategoryId = ex.subCategoryId,
                    subCategoryName = ex.subCategoryName,
                    subSubCategoryId = ex.subSubCategoryId,
                    subSubCategoryName = ex.subSubCategoryName,
                    amount = ex.amount,
                    date = ex.date,
                    title = ex.title,
                    location = ex.location,
                    member = ex.member.ifBlank { "পরিবার (যৌথ)" }
                )
            )
            importedExpenses += 1
        }

        return RestoreResult(
            importedExpenses = importedExpenses,
            importedDeposits = importedDeposits,
            importedBudgets = importedBudgets
        )
    }

    companion object {
        const val LOCAL_GUEST_UID = "__local_guest__"
        private const val PREFS_NAME = "grihakosh_prefs"
        private const val LOCAL_GUEST_STORAGE_KEY = "grihakosh_local_guest_v1"
        private const val OFFLINE_LOCAL_COMMIT_GRACE_MS = 60L
        private const val ONLINE_WRITE_ACK_TIMEOUT_MS = 3500L

        fun isLocalGuest(uid: String): Boolean = uid == LOCAL_GUEST_UID
    }
}
