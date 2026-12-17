package com.grihakosh.app

import android.app.Activity
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Login
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.grihakosh.app.data.firebase.FirebaseConfig
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.components.AccountDialog
import com.grihakosh.app.ui.components.AccountTypesDialog
import com.grihakosh.app.ui.components.AddDepositDialog
import com.grihakosh.app.ui.components.AddExpenseDialog
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.screens.AboutScreen
import com.grihakosh.app.ui.screens.AccountsScreen
import com.grihakosh.app.ui.screens.AuthGateScreen
import com.grihakosh.app.ui.screens.BudgetsScreen
import com.grihakosh.app.ui.screens.ExpensesScreen
import com.grihakosh.app.ui.screens.HomeScreen
import com.grihakosh.app.ui.screens.SyncAndExportScreen
import com.grihakosh.app.ui.theme.GkColors
import com.grihakosh.app.ui.theme.GrihakoshTheme
import com.grihakosh.app.ui.viewmodel.BudgetViewModel
import com.grihakosh.app.ui.viewmodel.NavTab
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            GrihakoshTheme {
                GrihakoshAppRoot()
            }
        }
    }
}

@Composable
fun GrihakoshAppRoot(viewModel: BudgetViewModel = viewModel()) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)

    val authReady by viewModel.authReady.collectAsState()
    val authUser by viewModel.authUser.collectAsState()
    val isOnline by viewModel.isOnline.collectAsState()
    val hasPendingWrites by viewModel.hasPendingWrites.collectAsState()

    val workspace by viewModel.workspace.collectAsState()
    val accounts by viewModel.accounts.collectAsState()
    val budgets by viewModel.budgets.collectAsState()
    val budgetItems by viewModel.budgetItems.collectAsState()
    val expenses by viewModel.expenses.collectAsState()
    val deposits by viewModel.deposits.collectAsState()
    val dataLoading by viewModel.dataLoading.collectAsState()
    val accountTypes by viewModel.accountTypes.collectAsState()
    val accountTypeBindings by viewModel.accountTypeBindings.collectAsState()

    val activeTab by viewModel.activeTab.collectAsState()
    val selectedMonthKey by viewModel.selectedMonthKey.collectAsState()
    val expenseCategoryFilter by viewModel.expenseCategoryFilter.collectAsState()
    val expenseSearchQuery by viewModel.expenseSearchQuery.collectAsState()
    val expenseSearchAllMonths by viewModel.expenseSearchAllMonths.collectAsState()

    val authModalOpen by viewModel.authModalOpen.collectAsState()
    val expenseModalOpen by viewModel.expenseModalOpen.collectAsState()
    val editingExpense by viewModel.editingExpense.collectAsState()
    val presetExpenseTarget by viewModel.presetExpenseTarget.collectAsState()
    val accountModalOpen by viewModel.accountModalOpen.collectAsState()
    val editingAccount by viewModel.editingAccount.collectAsState()
    val accountTypesModalOpen by viewModel.accountTypesModalOpen.collectAsState()
    val lastAddedTypeKey by viewModel.lastAddedTypeKey.collectAsState()
    val depositModalOpen by viewModel.depositModalOpen.collectAsState()
    val depositAccountId by viewModel.depositAccountId.collectAsState()

    var accountFilter by remember { mutableStateOf("all") }
    var googleAuthLoading by remember { mutableStateOf(false) }
    var googleAuthError by remember { mutableStateOf<String?>(null) }

    val googleLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode != Activity.RESULT_OK) {
            googleAuthLoading = false
            googleAuthError = "লগইন পপ-আপটি বন্ধ করা হয়েছে। সম্পূর্ণ করতে আবার চেষ্টা করুন।"
            return@rememberLauncherForActivityResult
        }
        val task = GoogleSignIn.getSignedInAccountFromIntent(result.data)
        try {
            val account = task.getResult(ApiException::class.java)
            val idToken = account.idToken
            if (idToken.isNullOrBlank()) {
                googleAuthLoading = false
                googleAuthError = "Google ID টোকেন পাওয়া যায়নি। Firebase Console-এ SHA-1 ও Web Client ID যোগ করুন।"
                return@rememberLauncherForActivityResult
            }
            scope.launch {
                try {
                    viewModel.signInWithGoogleIdToken(idToken)
                    googleAuthError = null
                } catch (err: Exception) {
                    googleAuthError = err.message ?: "লগইন সম্পন্ন করা যায়নি।"
                } finally {
                    googleAuthLoading = false
                }
            }
        } catch (err: ApiException) {
            googleAuthLoading = false
            googleAuthError = "Google লগইন ব্যর্থ হয়েছে (কোড ${err.statusCode})।"
        }
    }

    fun launchGoogleSignIn() {
        googleAuthError = null
        val clientId = FirebaseConfig.getOAuthClientId(context)
        if (clientId.isBlank()) {
            googleAuthError = "Android অ্যাপের জন্য google-services.json এবং OAuth Client ID কনফিগার প্রয়োজন। আপাতত লোকাল মোডে সব ফিচার ব্যবহার করতে পারবেন।"
            return
        }
        googleAuthLoading = true
        val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(clientId)
            .requestEmail()
            .build()
        val client = GoogleSignIn.getClient(context, gso)
        googleLauncher.launch(client.signInIntent)
    }

    BackHandler(
        enabled = authModalOpen ||
            accountTypesModalOpen ||
            accountModalOpen ||
            expenseModalOpen ||
            depositModalOpen ||
            drawerState.isOpen ||
            activeTab != NavTab.HOME
    ) {
        when {
            authModalOpen -> viewModel.closeAuthModal()
            accountTypesModalOpen -> viewModel.closeAccountTypesModal()
            accountModalOpen -> viewModel.closeAccountModal()
            expenseModalOpen -> viewModel.closeExpenseModal()
            depositModalOpen -> viewModel.closeDepositModal()
            drawerState.isOpen -> scope.launch { drawerState.close() }
            activeTab != NavTab.HOME -> viewModel.navigate(NavTab.HOME, "all")
        }
    }

    if (!authReady) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(GkColors.BgCanvas),
            contentAlignment = Alignment.Center
        ) {
            Text(text = "লোড হচ্ছে...", fontSize = 14.sp, color = GkColors.Slate600)
        }
        return
    }

    if (authModalOpen && authUser == null) {
        AuthGateScreen(
            isOnline = isOnline,
            loading = googleAuthLoading,
            errorMsg = googleAuthError,
            onGoogleSignInClick = { launchGoogleSignIn() },
            onContinueWithoutLogin = { viewModel.closeAuthModal() }
        )
        return
    }

    val currency = workspace?.currency ?: "BDT"
    val monthOptions = remember(selectedMonthKey, budgets) {
        val base = Formatters.getMonthOptions(Formatters.getCurrentMonthKey())
        (base + selectedMonthKey + budgets.map { it.monthKey })
            .distinct()
            .sortedDescending()
    }

    val sidebarItems = remember {
        listOf(
            NavTab.HOME to Icons.Outlined.Home,
            NavTab.SYNC to Icons.Outlined.Cloud,
            NavTab.ABOUT to Icons.Outlined.Info
        )
    }
    val bottomItems = remember {
        listOf(
            NavTab.HOME to Icons.Outlined.Home,
            NavTab.BUDGETS to Icons.Outlined.CalendarMonth,
            NavTab.ACCOUNTS to Icons.Outlined.AccountBalanceWallet,
            NavTab.EXPENSES to Icons.Outlined.ReceiptLong,
            NavTab.SYNC to Icons.Outlined.Cloud
        )
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = GkColors.White,
                modifier = Modifier.width(276.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxHeight()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 18.dp, vertical = 14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "গৃহকোষ",
                            fontSize = 21.sp,
                            fontWeight = FontWeight.Bold,
                            color = GkColors.Slate900
                        )
                        IconButton(onClick = { scope.launch { drawerState.close() } }) {
                            Icon(Icons.Outlined.Close, contentDescription = "মেনু বন্ধ করুন", tint = GkColors.Slate500)
                        }
                    }
                    HorizontalDivider(color = GkColors.Slate200)

                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(horizontal = 12.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        sidebarItems.forEach { (tab, icon) ->
                            val selected = activeTab == tab
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (selected) GkColors.TealSoft70.copy(alpha = 0.45f) else GkColors.White)
                                    .clickable {
                                        viewModel.navigate(tab, "all")
                                        scope.launch { drawerState.close() }
                                    }
                                    .padding(horizontal = 14.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (tab == NavTab.HOME) {
                                    HomeNavIcon(
                                        active = selected,
                                        tint = if (selected) GkColors.Teal700 else GkColors.Slate600,
                                        modifier = Modifier.size(19.dp)
                                    )
                                } else {
                                    Icon(
                                        imageVector = icon,
                                        contentDescription = null,
                                        tint = if (selected) GkColors.Teal700 else GkColors.Slate600,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                Spacer(modifier = Modifier.width(12.dp))
                                Text(
                                    text = tab.labelBn,
                                    fontSize = 14.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (selected) GkColors.Teal700 else GkColors.Slate700
                                )
                            }
                        }
                    }

                    HorizontalDivider(color = GkColors.Slate200)
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = workspace?.familyName ?: authUser?.displayName ?: "আমার পরিবার",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate900,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = authUser?.email ?: "লোকাল মোড (লগইন ঐচ্ছিক)",
                            fontSize = 11.5.sp,
                            color = GkColors.Slate500,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (authUser != null) {
                            GkSoftButton(
                                text = "লগ-আউট করুন",
                                leadingIcon = Icons.Outlined.Logout,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    viewModel.signOut()
                                    scope.launch { drawerState.close() }
                                }
                            )
                        } else {
                            GkSoftButton(
                                text = "Google লগইন করুন",
                                backgroundColor = GkColors.TealSoft70,
                                contentColor = GkColors.Teal700,
                                leadingIcon = Icons.Outlined.Login,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    scope.launch { drawerState.close() }
                                    viewModel.openAuthModal()
                                }
                            )
                        }
                    }
                }
            }
        }
    ) {
        Scaffold(
            containerColor = GkColors.BgCanvas,
            topBar = {
                Surface(
                    color = GkColors.White,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.statusBarsPadding()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp)
                                .padding(horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                    Icon(
                                        Icons.Outlined.Menu,
                                        contentDescription = "মেনু খুলুন",
                                        tint = GkColors.Slate600
                                    )
                                }
                                Text(
                                    text = activeTab.pageTitleBn,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = GkColors.Slate900,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }

                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { viewModel.openDatabaseSearch("") }) {
                                    Icon(
                                        Icons.Outlined.Search,
                                        contentDescription = "সম্পূর্ণ ডাটাবেজে খুঁজুন",
                                        tint = GkColors.Slate600,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                                Surface(
                                    onClick = { viewModel.openAddExpense(null) },
                                    shape = RoundedCornerShape(8.dp),
                                    color = GkColors.Teal700
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            Icons.Rounded.Add,
                                            contentDescription = null,
                                            tint = GkColors.White,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(3.dp))
                                        Text(
                                            text = "খরচ",
                                            color = GkColors.White,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.width(4.dp))
                            }
                        }

                        HorizontalDivider(color = GkColors.Slate100)

                        // Compact Mobile Month Selector Bar matching App.tsx
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(GkColors.White)
                                .padding(horizontal = 12.dp, vertical = 3.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "নির্বাচিত মাস:",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                color = GkColors.Slate500
                            )
                            MonthSwitcherControl(
                                selectedMonthKey = selectedMonthKey,
                                monthOptions = monthOptions,
                                onPrev = { viewModel.shiftMonth(-1) },
                                onNext = { viewModel.shiftMonth(1) },
                                onSelect = { viewModel.setSelectedMonth(it) }
                            )
                        }
                        HorizontalDivider(color = GkColors.Slate200)
                    }
                }
            },
            bottomBar = {
                Surface(color = GkColors.White, modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.navigationBarsPadding()) {
                        HorizontalDivider(color = GkColors.Slate200)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            bottomItems.forEach { (tab, icon) ->
                                val selected = activeTab == tab
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .fillMaxHeight()
                                        .clickable { viewModel.navigate(tab, "all") },
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center
                                ) {
                                    if (tab == NavTab.HOME) {
                                        HomeNavIcon(
                                            active = selected,
                                            tint = if (selected) GkColors.Teal700 else GkColors.Slate500,
                                            modifier = Modifier.size(20.dp)
                                        )
                                    } else {
                                        Icon(
                                            imageVector = icon,
                                            contentDescription = tab.shortLabelBn,
                                            tint = if (selected) GkColors.Teal700 else GkColors.Slate500,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = tab.shortLabelBn,
                                        fontSize = 11.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        color = if (selected) GkColors.Teal700 else GkColors.Slate500,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .then(
                            if (activeTab == NavTab.HOME) Modifier
                            else Modifier.verticalScroll(rememberScrollState())
                        )
                        .padding(horizontal = 12.dp, vertical = 14.dp)
                ) {
                    if (dataLoading) {
                        LoadingPlaceholder()
                    } else {
                        when (activeTab) {
                            NavTab.HOME -> HomeScreen(
                                workspace = workspace,
                                selectedMonthKey = selectedMonthKey,
                                accounts = accounts,
                                budgets = budgets,
                                budgetItems = budgetItems,
                                expenses = expenses,
                                currency = currency,
                                onSeedSample = { viewModel.seedSampleFamilyData() },
                                onAddAccount = { viewModel.openNewAccount() },
                                onNavigate = { tab, cat -> viewModel.navigate(tab, cat) }
                            )

                            NavTab.BUDGETS -> BudgetsScreen(
                                viewModel = viewModel,
                                selectedMonthKey = selectedMonthKey,
                                onSelectMonth = { viewModel.setSelectedMonth(it) },
                                budgets = budgets,
                                budgetItems = budgetItems,
                                expenses = expenses,
                                currency = currency
                            )

                            NavTab.ACCOUNTS -> AccountsScreen(
                                accounts = accounts,
                                accountTypes = accountTypes,
                                accountTypeBindings = accountTypeBindings,
                                expenses = expenses,
                                deposits = deposits,
                                selectedMonthKey = selectedMonthKey,
                                currency = currency,
                                onOpenNewAccount = { viewModel.openNewAccount() },
                                onEditAccount = { viewModel.openEditAccount(it) },
                                onDeleteAccount = { viewModel.deleteAccount(it.id) },
                                onDeleteDeposit = { viewModel.deleteDeposit(it) },
                                onOpenDeposit = { viewModel.openDepositModal(it) },
                                onOpenManageTypes = { viewModel.openAccountTypesModal() }
                            )

                            NavTab.EXPENSES -> ExpensesScreen(
                                selectedMonthKey = selectedMonthKey,
                                expenses = expenses,
                                accounts = accounts,
                                budgetItems = budgetItems,
                                currency = currency,
                                searchQuery = expenseSearchQuery,
                                searchAllMonths = expenseSearchAllMonths,
                                categoryFilter = expenseCategoryFilter,
                                accountFilter = accountFilter,
                                onSearchQueryChange = { viewModel.setExpenseSearchQuery(it) },
                                onSearchAllMonthsChange = { viewModel.setExpenseSearchAllMonths(it) },
                                onCategoryFilterChange = { viewModel.setExpenseCategoryFilter(it) },
                                onAccountFilterChange = { accountFilter = it },
                                onAddExpense = { viewModel.openAddExpense(null) },
                                onEditExpense = { viewModel.openEditExpense(it) },
                                onDeleteExpense = { viewModel.deleteExpense(it) }
                            )

                            NavTab.SYNC -> SyncAndExportScreen(
                                viewModel = viewModel,
                                authUser = authUser,
                                isOnline = isOnline,
                                workspace = workspace,
                                accounts = accounts,
                                budgets = budgets,
                                expenses = expenses,
                                deposits = deposits,
                                onOpenLogin = { viewModel.openAuthModal() }
                            )

                            NavTab.ABOUT -> AboutScreen()
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))
                }

                // Subtle Offline / Pending indicator pill matching OfflineIndicator.tsx
                if (!isOnline || hasPendingWrites) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(12.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (!isOnline) GkColors.Amber50 else GkColors.TealSoft70)
                            .border(
                                1.dp,
                                if (!isOnline) GkColors.Amber200 else GkColors.Teal700.copy(alpha = 0.3f),
                                RoundedCornerShape(999.dp)
                            )
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.WifiOff,
                            contentDescription = null,
                            tint = if (!isOnline) GkColors.Amber700 else GkColors.Teal700,
                            modifier = Modifier.size(13.dp)
                        )
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = if (!isOnline) "অফলাইন মোড" else "সিঙ্ক অপেক্ষমাণ...",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = if (!isOnline) GkColors.Amber800 else GkColors.Teal700
                        )
                    }
                }
            }
        }
    }

    // Modals
    if (expenseModalOpen) {
        AddExpenseDialog(
            viewModel = viewModel,
            accounts = accounts,
            budgetItems = budgetItems,
            currency = currency,
            defaultMonthKey = selectedMonthKey,
            editingExpense = editingExpense,
            presetTarget = presetExpenseTarget,
            onDismiss = { viewModel.closeExpenseModal() },
            onOpenAddAccount = { viewModel.openNewAccount() }
        )
    }

    if (accountModalOpen) {
        AccountDialog(
            viewModel = viewModel,
            accountTypes = accountTypes,
            accountTypeBindings = accountTypeBindings,
            editingAccount = editingAccount,
            lastAddedTypeKey = lastAddedTypeKey,
            onDismiss = { viewModel.closeAccountModal() },
            onOpenManageTypes = { viewModel.openAccountTypesModal() }
        )
    }

    if (accountTypesModalOpen) {
        AccountTypesDialog(
            viewModel = viewModel,
            accountTypes = accountTypes,
            accountTypeBindings = accountTypeBindings,
            accounts = accounts,
            onDismiss = { viewModel.closeAccountTypesModal() }
        )
    }

    if (depositModalOpen) {
        AddDepositDialog(
            viewModel = viewModel,
            accounts = accounts,
            currency = currency,
            preselectedAccountId = depositAccountId,
            onDismiss = { viewModel.closeDepositModal() }
        )
    }
}

@Composable
private fun MonthSwitcherControl(
    selectedMonthKey: String,
    monthOptions: List<String>,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onSelect: (String) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(GkColors.Slate100)
            .padding(1.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(5.dp))
                .clickable { onPrev() }
                .padding(2.dp)
        ) {
            Icon(Icons.Rounded.ChevronLeft, contentDescription = "আগের মাস", tint = GkColors.Slate600, modifier = Modifier.size(15.dp))
        }
        Box {
            Row(
                modifier = Modifier
                    .clickable { expanded = true }
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = Formatters.formatMonthLabelBn(selectedMonthKey),
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Slate800
                )
                Spacer(modifier = Modifier.width(2.dp))
                Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = null, tint = GkColors.Slate600, modifier = Modifier.size(14.dp))
            }
            DropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false },
                containerColor = GkColors.White
            ) {
                monthOptions.forEach { mk ->
                    DropdownMenuItem(
                        text = {
                            Text(
                                text = Formatters.formatMonthLabelBn(mk),
                                fontSize = 13.sp,
                                fontWeight = if (mk == selectedMonthKey) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (mk == selectedMonthKey) GkColors.Teal700 else GkColors.Slate800
                            )
                        },
                        onClick = {
                            expanded = false
                            onSelect(mk)
                        }
                    )
                }
            }
        }
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(5.dp))
                .clickable { onNext() }
                .padding(2.dp)
        ) {
            Icon(Icons.Rounded.ChevronRight, contentDescription = "পরের মাস", tint = GkColors.Slate600, modifier = Modifier.size(15.dp))
        }
    }
}

@Composable
private fun LoadingPlaceholder() {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            repeat(4) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(82.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(GkColors.White)
                        .border(1.dp, GkColors.Slate200, RoundedCornerShape(10.dp))
                )
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(260.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(GkColors.White)
                .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
        )
    }
}

@Composable
private fun HomeNavIcon(
    active: Boolean,
    tint: Color,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        val sx = size.width / 24f
        val sy = size.height / 24f
        fun px(x: Float) = x * sx
        fun py(y: Float) = y * sy

        val roofPath = Path().apply {
            moveTo(px(2.5f), py(10.8f))
            lineTo(px(12f), py(3.2f))
            lineTo(px(21.5f), py(10.8f))
        }

        if (active) {
            val houseFillPath = Path().apply {
                fillType = PathFillType.EvenOdd
                moveTo(px(12f), py(3.2f))
                lineTo(px(19.5f), py(9.2f))
                lineTo(px(19.5f), py(18.5f))
                arcTo(
                    rect = Rect(px(15.5f), py(16.5f), px(19.5f), py(20.5f)),
                    startAngleDegrees = 0f,
                    sweepAngleDegrees = 90f,
                    forceMoveTo = false
                )
                lineTo(px(6.5f), py(20.5f))
                arcTo(
                    rect = Rect(px(4.5f), py(16.5f), px(8.5f), py(20.5f)),
                    startAngleDegrees = 90f,
                    sweepAngleDegrees = 90f,
                    forceMoveTo = false
                )
                lineTo(px(4.5f), py(9.2f))
                close()

                // Arched doorway cutout
                moveTo(px(9.75f), py(20.5f))
                lineTo(px(9.75f), py(15.25f))
                arcTo(
                    rect = Rect(px(9.75f), py(13.0f), px(14.25f), py(17.5f)),
                    startAngleDegrees = 180f,
                    sweepAngleDegrees = 180f,
                    forceMoveTo = false
                )
                lineTo(px(14.25f), py(20.5f))
                close()
            }
            drawPath(path = houseFillPath, color = tint)
            drawPath(
                path = roofPath,
                color = tint,
                style = Stroke(width = 2.0f * sx, cap = StrokeCap.Round, join = StrokeJoin.Round)
            )
        } else {
            val softBody = Path().apply {
                addRoundRect(
                    RoundRect(
                        left = px(4.5f),
                        top = py(9.2f),
                        right = px(19.5f),
                        bottom = py(20.5f),
                        bottomLeftCornerRadius = CornerRadius(px(2f), py(2f)),
                        bottomRightCornerRadius = CornerRadius(px(2f), py(2f))
                    )
                )
            }
            drawPath(path = softBody, color = tint.copy(alpha = 0.08f))

            val wallPath = Path().apply {
                moveTo(px(4.5f), py(9.2f))
                lineTo(px(4.5f), py(18.5f))
                arcTo(
                    rect = Rect(px(4.5f), py(16.5f), px(8.5f), py(20.5f)),
                    startAngleDegrees = 180f,
                    sweepAngleDegrees = -90f,
                    forceMoveTo = false
                )
                lineTo(px(17.5f), py(20.5f))
                arcTo(
                    rect = Rect(px(15.5f), py(16.5f), px(19.5f), py(20.5f)),
                    startAngleDegrees = 90f,
                    sweepAngleDegrees = -90f,
                    forceMoveTo = false
                )
                lineTo(px(19.5f), py(9.2f))
            }
            val doorPath = Path().apply {
                moveTo(px(9.75f), py(20.5f))
                lineTo(px(9.75f), py(15.25f))
                arcTo(
                    rect = Rect(px(9.75f), py(13.0f), px(14.25f), py(17.5f)),
                    startAngleDegrees = 180f,
                    sweepAngleDegrees = 180f,
                    forceMoveTo = false
                )
                lineTo(px(14.25f), py(20.5f))
            }
            val stroke = Stroke(width = 1.85f * sx, cap = StrokeCap.Round, join = StrokeJoin.Round)
            drawPath(path = roofPath, color = tint, style = stroke)
            drawPath(path = wallPath, color = tint, style = stroke)
            drawPath(path = doorPath, color = tint, style = stroke)
        }
    }
}
