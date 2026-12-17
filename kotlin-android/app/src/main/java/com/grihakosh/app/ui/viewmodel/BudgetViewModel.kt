package com.grihakosh.app.ui.viewmodel

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.grihakosh.app.data.firebase.FirebaseConfig
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.AccountTypeIconKey
import com.grihakosh.app.data.model.AccountTypeItem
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
import com.grihakosh.app.data.repository.BudgetRepository
import com.grihakosh.app.data.repository.RestoreResult
import com.grihakosh.app.data.util.Formatters
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

enum class NavTab(val labelBn: String, val shortLabelBn: String, val pageTitleBn: String) {
    HOME("ড্যাশবোর্ড", "হোম", "পারিবারিক বাজেট ড্যাশবোর্ড"),
    BUDGETS("মাসিক বাজেট", "বাজেট", "মাসিক বাজেট পরিকল্পনা"),
    ACCOUNTS("অ্যাকাউন্ট ও জমা", "অ্যাকাউন্ট", "অ্যাকাউন্ট ও তহবিল"),
    EXPENSES("দৈনিক খরচ", "খরচ", "দৈনিক খরচের খাতা"),
    SYNC("ডাটা সিঙ্ক", "সিঙ্ক", "Google Drive সিঙ্ক ও ফাইল"),
    ABOUT("অ্যাবাউট", "অ্যাবাউট", "অ্যাবাউট")
}

data class ExpensePresetTarget(
    val category: String? = null,
    val subCategoryId: String? = null,
    val subSubCategoryId: String? = null
)

class BudgetViewModel(application: Application) : AndroidViewModel(application) {
    val repository = BudgetRepository(application)

    private val _authUser = MutableStateFlow<FirebaseUser?>(null)
    val authUser: StateFlow<FirebaseUser?> = _authUser.asStateFlow()

    private val _authReady = MutableStateFlow(false)
    val authReady: StateFlow<Boolean> = _authReady.asStateFlow()

    private val _isOnline = MutableStateFlow(repository.isOnline())
    val isOnline: StateFlow<Boolean> = _isOnline.asStateFlow()

    private val _workspace = MutableStateFlow<UserWorkspace?>(null)
    val workspace: StateFlow<UserWorkspace?> = _workspace.asStateFlow()

    private val _accounts = MutableStateFlow<List<Account>>(emptyList())
    val accounts: StateFlow<List<Account>> = _accounts.asStateFlow()

    private val _budgets = MutableStateFlow<List<MonthlyBudget>>(emptyList())
    val budgets: StateFlow<List<MonthlyBudget>> = _budgets.asStateFlow()

    private val _budgetItems = MutableStateFlow<List<BudgetItem>>(emptyList())
    val budgetItems: StateFlow<List<BudgetItem>> = _budgetItems.asStateFlow()

    private val _expenses = MutableStateFlow<List<Expense>>(emptyList())
    val expenses: StateFlow<List<Expense>> = _expenses.asStateFlow()

    private val _deposits = MutableStateFlow<List<Deposit>>(emptyList())
    val deposits: StateFlow<List<Deposit>> = _deposits.asStateFlow()

    private val _dataLoading = MutableStateFlow(true)
    val dataLoading: StateFlow<Boolean> = _dataLoading.asStateFlow()

    private val _pendingSyncMap = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    val hasPendingWrites: StateFlow<Boolean> = _pendingSyncMap
        .combine(_isOnline) { map, _ -> map.values.any { it } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    private val _activeTab = MutableStateFlow(NavTab.HOME)
    val activeTab: StateFlow<NavTab> = _activeTab.asStateFlow()

    private val _selectedMonthKey = MutableStateFlow(Formatters.getCurrentMonthKey())
    val selectedMonthKey: StateFlow<String> = _selectedMonthKey.asStateFlow()

    private val _expenseCategoryFilter = MutableStateFlow("all")
    val expenseCategoryFilter: StateFlow<String> = _expenseCategoryFilter.asStateFlow()

    private val _expenseSearchQuery = MutableStateFlow("")
    val expenseSearchQuery: StateFlow<String> = _expenseSearchQuery.asStateFlow()

    private val _expenseSearchAllMonths = MutableStateFlow(false)
    val expenseSearchAllMonths: StateFlow<Boolean> = _expenseSearchAllMonths.asStateFlow()

    private val _authModalOpen = MutableStateFlow(false)
    val authModalOpen: StateFlow<Boolean> = _authModalOpen.asStateFlow()

    private val _expenseModalOpen = MutableStateFlow(false)
    val expenseModalOpen: StateFlow<Boolean> = _expenseModalOpen.asStateFlow()

    private val _editingExpense = MutableStateFlow<Expense?>(null)
    val editingExpense: StateFlow<Expense?> = _editingExpense.asStateFlow()

    private val _presetExpenseTarget = MutableStateFlow<ExpensePresetTarget?>(null)
    val presetExpenseTarget: StateFlow<ExpensePresetTarget?> = _presetExpenseTarget.asStateFlow()

    private val _accountModalOpen = MutableStateFlow(false)
    val accountModalOpen: StateFlow<Boolean> = _accountModalOpen.asStateFlow()

    private val _editingAccount = MutableStateFlow<Account?>(null)
    val editingAccount: StateFlow<Account?> = _editingAccount.asStateFlow()

    private val _accountTypesModalOpen = MutableStateFlow(false)
    val accountTypesModalOpen: StateFlow<Boolean> = _accountTypesModalOpen.asStateFlow()

    private val _lastAddedTypeKey = MutableStateFlow<String?>(null)
    val lastAddedTypeKey: StateFlow<String?> = _lastAddedTypeKey.asStateFlow()

    private val _depositModalOpen = MutableStateFlow(false)
    val depositModalOpen: StateFlow<Boolean> = _depositModalOpen.asStateFlow()

    private val _depositAccountId = MutableStateFlow<String?>(null)
    val depositAccountId: StateFlow<String?> = _depositAccountId.asStateFlow()

    private val _syncError = MutableStateFlow<String?>(null)
    val syncError: StateFlow<String?> = _syncError.asStateFlow()

    val accountTypes: StateFlow<List<AccountTypeItem>> = _budgetItems
        .combine(_accounts) { items, _ -> Formatters.extractAccountTypesFromBudgetItems(items) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val accountTypeBindings: StateFlow<Map<String, Formatters.AccountTypeBinding>> = _budgetItems
        .combine(_accounts) { items, _ -> Formatters.extractAccountTypeBindings(items) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyMap())

    private var subscriptionJobs: List<Job> = emptyList()
    private val firebaseAuth: FirebaseAuth? = FirebaseConfig.getAuth(application)
    private val authListener = FirebaseAuth.AuthStateListener { auth ->
        val user = auth.currentUser
        _authUser.value = user
        _authReady.value = true
        if (user != null) {
            _authModalOpen.value = false
        } else {
            _pendingSyncMap.value = emptyMap()
        }
        bindDataStreams(user?.uid ?: BudgetRepository.LOCAL_GUEST_UID, user?.displayName)
    }

    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    init {
        FirebaseConfig.ensureInitialized(application)
        viewModelScope.launch {
            FirebaseConfig.testConnection(application)
        }
        registerNetworkMonitor()
        if (firebaseAuth != null) {
            firebaseAuth.addAuthStateListener(authListener)
        } else {
            _authReady.value = true
            bindDataStreams(BudgetRepository.LOCAL_GUEST_UID, null)
        }
    }

    private fun registerNetworkMonitor() {
        val cm = getApplication<Application>().getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                _isOnline.value = true
                val uid = activeUid()
                if (!BudgetRepository.isLocalGuest(uid)) {
                    viewModelScope.launch {
                        runCatching { repository.ensureWorkspace(uid, _authUser.value?.displayName) }
                    }
                }
            }

            override fun onLost(network: Network) {
                _isOnline.value = repository.isOnline()
            }

            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                _isOnline.value = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            }
        }
        networkCallback = cb
        runCatching {
            cm.registerNetworkCallback(NetworkRequest.Builder().build(), cb)
        }
    }

    fun activeUid(): String = _authUser.value?.uid ?: BudgetRepository.LOCAL_GUEST_UID

    private fun updatePending(key: String, pending: Boolean) {
        val cur = _pendingSyncMap.value
        if (cur[key] == pending) return
        _pendingSyncMap.value = cur + (key to pending)
    }

    private fun bindDataStreams(uid: String, displayName: String?) {
        subscriptionJobs.forEach { it.cancel() }
        _dataLoading.value = true
        _syncError.value = null

        val jobs = mutableListOf<Job>()
        jobs += viewModelScope.launch {
            runCatching { repository.ensureWorkspace(uid, displayName) }
                .onFailure { _syncError.value = it.message }
        }
        jobs += viewModelScope.launch {
            repository.observeWorkspace(uid) { updatePending("workspace", it) }
                .catch { _syncError.value = it.message }
                .collect { _workspace.value = it }
        }
        jobs += viewModelScope.launch {
            repository.observeAccounts(uid) { updatePending("accounts", it) }
                .catch {
                    _syncError.value = it.message
                    _dataLoading.value = false
                }
                .collect {
                    _accounts.value = it
                    _dataLoading.value = false
                }
        }
        jobs += viewModelScope.launch {
            repository.observeBudgets(uid) { updatePending("budgets", it) }
                .catch { _syncError.value = it.message }
                .collect { _budgets.value = it }
        }
        jobs += viewModelScope.launch {
            repository.observeBudgetItems(uid) { updatePending("budgetItems", it) }
                .catch { _syncError.value = it.message }
                .collect { _budgetItems.value = it }
        }
        jobs += viewModelScope.launch {
            repository.observeExpenses(uid) { updatePending("expenses", it) }
                .catch { _syncError.value = it.message }
                .collect { _expenses.value = it }
        }
        jobs += viewModelScope.launch {
            repository.observeDeposits(uid) { updatePending("deposits", it) }
                .catch { _syncError.value = it.message }
                .collect { _deposits.value = it }
        }
        subscriptionJobs = jobs
    }

    // ─────────────────────────── Navigation & Modals ───────────────────────────

    fun navigate(tab: NavTab, categoryFilter: String = "all") {
        _activeTab.value = tab
        _expenseCategoryFilter.value = categoryFilter
        if (tab != NavTab.EXPENSES) {
            _expenseSearchAllMonths.value = false
            _expenseSearchQuery.value = ""
        }
    }

    fun openDatabaseSearch(query: String = "") {
        _activeTab.value = NavTab.EXPENSES
        _expenseCategoryFilter.value = "all"
        _expenseSearchAllMonths.value = true
        _expenseSearchQuery.value = query
    }

    fun setSelectedMonth(monthKey: String) {
        _selectedMonthKey.value = monthKey
    }

    fun shiftMonth(delta: Int) {
        _selectedMonthKey.value = Formatters.shiftMonthKey(_selectedMonthKey.value, delta)
    }

    fun setExpenseSearchQuery(q: String) {
        _expenseSearchQuery.value = q
    }

    fun setExpenseSearchAllMonths(allMonths: Boolean) {
        _expenseSearchAllMonths.value = allMonths
    }

    fun setExpenseCategoryFilter(cat: String) {
        _expenseCategoryFilter.value = cat
    }

    fun openAuthModal() {
        _authModalOpen.value = true
    }

    fun closeAuthModal() {
        _authModalOpen.value = false
    }

    fun openAddExpense(preset: ExpensePresetTarget? = null) {
        _editingExpense.value = null
        _presetExpenseTarget.value = preset
        _expenseModalOpen.value = true
    }

    fun openEditExpense(expense: Expense) {
        _editingExpense.value = expense
        _presetExpenseTarget.value = null
        _expenseModalOpen.value = true
    }

    fun closeExpenseModal() {
        _expenseModalOpen.value = false
        _editingExpense.value = null
        _presetExpenseTarget.value = null
    }

    fun openNewAccount() {
        _editingAccount.value = null
        _accountModalOpen.value = true
    }

    fun openEditAccount(account: Account) {
        _editingAccount.value = account
        _accountModalOpen.value = true
    }

    fun closeAccountModal() {
        _accountModalOpen.value = false
        _editingAccount.value = null
    }

    fun openAccountTypesModal() {
        _accountTypesModalOpen.value = true
    }

    fun closeAccountTypesModal() {
        _accountTypesModalOpen.value = false
    }

    fun setLastAddedTypeKey(key: String?) {
        _lastAddedTypeKey.value = key
    }

    fun openDepositModal(accountId: String? = null) {
        _depositAccountId.value = accountId
        _depositModalOpen.value = true
    }

    fun closeDepositModal() {
        _depositModalOpen.value = false
        _depositAccountId.value = null
    }

    // ─────────────────────────── Auth ───────────────────────────

    suspend fun signInWithGoogleIdToken(idToken: String) {
        val auth = firebaseAuth ?: throw IllegalStateException("Firebase Auth কনফিগার করা নেই।")
        val credential = GoogleAuthProvider.getCredential(idToken, null)
        auth.signInWithCredential(credential).await()
    }

    fun signOut() {
        firebaseAuth?.signOut()
    }

    // ─────────────────────────── Repository Facades ───────────────────────────

    suspend fun seedSampleFamilyData() {
        repository.seedSampleFamilyData(activeUid(), _selectedMonthKey.value)
    }

    suspend fun saveMonthlyBudget(
        monthKey: String,
        totalLimit: Double,
        categoryLimits: CategoryLimits,
        notes: String,
        isExisting: Boolean
    ) {
        repository.saveMonthlyBudget(activeUid(), monthKey, totalLimit, categoryLimits, notes, isExisting)
    }

    suspend fun saveBudgetItem(
        monthKey: String,
        categoryKey: String,
        nodeId: String,
        parentId: String,
        level: Int,
        name: String,
        limit: Double,
        hidden: Boolean = false,
        existingItemId: String? = null
    ): String = repository.saveBudgetItem(
        activeUid(),
        monthKey,
        categoryKey,
        nodeId,
        parentId,
        level,
        name,
        limit,
        hidden,
        existingItemId
    )

    suspend fun deleteOrHideBudgetNode(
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
        repository.deleteOrHideBudgetNode(
            activeUid(),
            monthKey,
            categoryKey,
            nodeId,
            parentId,
            level,
            name,
            isCustom,
            savedItemId,
            childSavedItemIds
        )
    }

    suspend fun addExpense(account: Account, input: ExpenseInput): String =
        repository.addExpenseAtomic(activeUid(), account, input)

    suspend fun updateExpenseMetadata(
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
        repository.updateExpenseMetadata(
            activeUid(),
            expenseId,
            title,
            category,
            categoryName,
            subCategoryId,
            subCategoryName,
            subSubCategoryId,
            subSubCategoryName,
            location,
            member,
            date
        )
    }

    suspend fun deleteExpense(expense: Expense) {
        repository.deleteExpenseAtomic(activeUid(), expense)
    }

    suspend fun createAccount(
        name: String,
        accountType: DefaultAccountType,
        initialBalance: Double,
        customBinding: Formatters.AccountTypeBinding?
    ): String = repository.createAccount(activeUid(), name, accountType, initialBalance, customBinding)

    suspend fun updateAccountInfo(
        accountId: String,
        name: String,
        accountType: DefaultAccountType,
        customBinding: Formatters.AccountTypeBinding?
    ) {
        repository.updateAccountInfo(activeUid(), accountId, name, accountType, customBinding)
    }

    suspend fun deleteAccount(accountId: String) {
        repository.deleteAccount(activeUid(), accountId)
    }

    suspend fun addAccountType(name: String, iconKey: AccountTypeIconKey): String {
        val key = repository.addAccountType(activeUid(), name, iconKey)
        _lastAddedTypeKey.value = key
        return key
    }

    suspend fun deleteOrHideAccountType(
        typeKey: String,
        name: String,
        iconKey: AccountTypeIconKey,
        isCustom: Boolean,
        savedItemId: String?
    ) {
        repository.deleteOrHideAccountType(activeUid(), typeKey, name, iconKey, isCustom, savedItemId)
    }

    suspend fun restoreDefaultAccountTypes() {
        repository.restoreDefaultAccountTypes(activeUid(), accountTypes.value)
    }

    suspend fun addDeposit(account: Account, amount: Double, source: String, date: String): String =
        repository.addDepositAtomic(activeUid(), account, amount, source, date)

    suspend fun deleteDeposit(deposit: Deposit) {
        repository.deleteDepositAtomic(activeUid(), deposit)
    }

    suspend fun updateWorkspaceProfile(familyName: String, currency: CurrencyCode) {
        repository.updateWorkspaceProfile(activeUid(), familyName, currency)
    }

    fun exportBackupJson(): String = repository.buildBackupJson(
        _workspace.value,
        _accounts.value,
        _budgets.value,
        _budgetItems.value,
        _expenses.value,
        _deposits.value
    )

    fun parseBackupJson(rawJson: String): FamilyBudgetBackupPayload =
        repository.parseBackupJson(rawJson)

    suspend fun restoreBackup(backup: FamilyBudgetBackupPayload): RestoreResult =
        repository.restoreBackup(
            activeUid(),
            backup,
            _accounts.value,
            _budgets.value,
            _expenses.value,
            _deposits.value
        )

    override fun onCleared() {
        super.onCleared()
        firebaseAuth?.removeAuthStateListener(authListener)
        val cm = getApplication<Application>().getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        networkCallback?.let { cb -> runCatching { cm?.unregisterNetworkCallback(cb) } }
    }
}
