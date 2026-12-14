import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate
} from 'react-router-dom'
import Header from './components/Header/Header'
import HomePage from './components/HomePage/HomePage'
import Login from './components/Login/Login'
import './index.css'
import Survey from './components/Survey/Survey'
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute'
import LandingPage from './components/LandingPage/LandingPage'
import TaskComparison from './components/TaskCoparison/TaskComparison'

function App () {
  return (
    <div>
      <Header />
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path='/' element={<LandingPage />} />
          <Route path='/login' element={<Login />} />
          <Route
            path='/home'
            element={
              <ProtectedRoute>
                <HomePage />
              </ProtectedRoute>
            }
          />
          <Route path='*' element={<Navigate to='/' />} />
          <Route path='/survey' element={<Survey />} />
          <Route path='/survey-comparison' element={<TaskComparison />} />
        </Routes>
      </Router>
    </div>
  )
}

export default App
